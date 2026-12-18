/**
 * Async Queue Engine (sqlite3-backed)
 * Auto Token Generator, Priority Sorter, Dynamic Wait Estimator,
 * Skill-Based Mechanic Auto-Assignment, Job Card Parts & 18% GST Invoicing
 */

'use strict';

const constants = require('../config/constants');
const { toLocalDateStr, toLocalDateTimeStr, calculateGstTotals } = require('./helpers');

async function generateNextToken(db, category, dateStr = null) {
    const date = dateStr || toLocalDateStr();
    const meta = constants.QUEUE_CATEGORIES[category] || constants.QUEUE_CATEGORIES.Servicing;
    const prefix = meta.prefix;

    const row = await db.get(
        'SELECT COALESCE(MAX(daily_seq), 0) AS max_seq FROM service_visits WHERE token_date = ? AND queue_category = ?',
        [date, category]
    );
    const nextSeq = Number(row?.max_seq || 0) + 1;

    return {
        token_number: `${prefix}-${String(nextSeq).padStart(3, '0')}`,
        token_date: date,
        daily_seq: nextSeq,
    };
}

function createDefaultTasksForService(category, serviceName) {
    const map = {
        Washing: [
            { title: 'Pre-rinse & exterior snow foam soak', done: false },
            { title: 'High-pressure wheel arch & underbody rinse', done: false },
            { title: 'Interior vacuum, mat clean & microfiber dry', done: false },
        ],
        Diagnostics: [
            { title: 'Connect diagnostic scanner / multimeter', done: false },
            { title: 'Capture fault codes & voltage telemetry', done: false },
            { title: 'Prepare inspection summary for advisor', done: false },
        ],
        Repairs: [
            { title: `Inspect reported issue (${serviceName})`, done: false },
            { title: 'Perform component repair / part replacement', done: false },
            { title: 'Safety torque check & road verification', done: false },
        ],
        Servicing: [
            { title: `Initial walkaround & ${serviceName} setup`, done: false },
            { title: 'Fluid, filter & safety point inspection', done: false },
            { title: 'Final QA check & wash wipe-down', done: false },
        ],
    };
    return JSON.stringify(map[category] || map.Servicing);
}

async function getQueueBayCapacities(db) {
    const caps = {};
    for (const cat of Object.keys(constants.QUEUE_CATEGORIES)) {
        caps[cat] = 0;
    }
    const users = await db.all("SELECT specialty FROM users WHERE role = 'mechanic' AND is_active = 1 AND availability != 'off-duty'");
    for (const u of users) {
        if (u.specialty === 'All') {
            for (const cat of Object.keys(constants.QUEUE_CATEGORIES)) caps[cat]++;
        } else if (Object.prototype.hasOwnProperty.call(caps, u.specialty)) {
            caps[u.specialty]++;
        }
    }
    for (const cat of Object.keys(caps)) {
        if (caps[cat] < 1) caps[cat] = 1;
    }
    return caps;
}

async function enrichVisits(db, visits) {
    const [customers, vehicles, catalog, users, invoices, allParts] = await Promise.all([
        db.tableAll('customers'),
        db.tableAll('vehicles'),
        db.tableAll('service_catalog'),
        db.tableAll('users'),
        db.tableAll('invoices'),
        db.tableAll('job_card_parts'),
    ]);

    const customersById = new Map(customers.map((c) => [Number(c.id), c]));
    const vehiclesById = new Map(vehicles.map((v) => [Number(v.id), v]));
    const catalogById = new Map(catalog.map((s) => [Number(s.id), s]));
    const usersById = new Map(users.map((u) => [Number(u.id), u]));
    const invoicesByVisit = new Map(invoices.map((i) => [Number(i.visit_id), i]));
    const partsByVisit = new Map();

    for (const p of allParts) {
        const vid = Number(p.visit_id);
        if (!partsByVisit.has(vid)) partsByVisit.set(vid, []);
        partsByVisit.get(vid).push(p);
    }

    return visits.map((v) => {
        const cust = customersById.get(Number(v.customer_id)) || {};
        const veh = vehiclesById.get(Number(v.vehicle_id)) || {};
        const srv = catalogById.get(Number(v.service_id)) || {};
        const mech = v.assigned_mechanic_id ? usersById.get(Number(v.assigned_mechanic_id)) : null;
        const inv = invoicesByVisit.get(Number(v.id)) || null;
        const parts = partsByVisit.get(Number(v.id)) || [];

        return {
            ...v,
            customer_name: cust.full_name || 'Customer',
            customer_phone: cust.phone || '',
            customer_email: cust.email || '',
            is_vip: Number(cust.is_vip || 0),
            plate_number: veh.plate_number || '',
            vehicle_type: veh.vehicle_type || '',
            make_model: veh.make_model || '',
            color: veh.color || '',
            service_name: srv.name || 'Service',
            base_price: Number(srv.base_price || 0),
            mechanic_name: mech ? mech.full_name : '',
            invoice_id: inv ? Number(inv.id) : null,
            invoice_number: inv ? inv.invoice_number : null,
            invoice_total: inv ? Number(inv.total_amount) : null,
            payment_status: inv ? inv.payment_status : null,
            parts_used: parts,
        };
    });
}

function priorityRank(p) {
    if (p === 'emergency') return 1;
    if (p === 'vip') return 2;
    return 3;
}

async function getQueueSnapshot(db, dateStr = null) {
    const date = dateStr || toLocalDateStr();
    const [capacities, rawVisits] = await Promise.all([
        getQueueBayCapacities(db),
        db.all("SELECT * FROM service_visits WHERE token_date = ? AND status != 'cancelled'", [date]),
    ]);
    const todaysVisits = await enrichVisits(db, rawVisits);

    const queues = {};
    for (const [cat, meta] of Object.entries(constants.QUEUE_CATEGORIES)) {
        queues[cat] = {
            category: cat,
            prefix: meta.prefix,
            label: meta.label,
            color: meta.color,
            bays: capacities[cat],
            in_progress: [],
            pending: [],
            completed: [],
            next_wait_mins: 0,
        };
    }

    const nowMs = Date.now();
    for (const v of todaysVisits) {
        const q = queues[v.queue_category];
        if (!q) continue;
        if (v.status === 'in-progress') {
            const startedMs = v.started_at ? new Date(v.started_at.replace(' ', 'T')).getTime() : nowMs;
            const elapsed = Math.max(0, Math.floor((nowMs - (Number.isNaN(startedMs) ? nowMs : startedMs)) / 60000));
            v.remaining_mins = Math.max(5, Number(v.est_minutes || 30) - elapsed);
            q.in_progress.push(v);
        } else if (v.status === 'pending') {
            q.pending.push(v);
        } else if (v.status === 'completed') {
            q.completed.push(v);
        }
    }

    const visitMetrics = {};
    for (const q of Object.values(queues)) {
        q.in_progress.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.daily_seq - b.daily_seq);
        q.pending.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.daily_seq - b.daily_seq);
        q.completed.sort((a, b) => b.id - a.id);

        const bayCount = Math.max(1, Number(q.bays));
        const bayLoads = new Array(bayCount).fill(0);

        q.in_progress.forEach((job, idx) => {
            if (idx < bayCount) {
                bayLoads[idx] = Number(job.remaining_mins);
            } else {
                bayLoads.sort((x, y) => x - y);
                bayLoads[0] += Number(job.remaining_mins);
            }
            visitMetrics[Number(job.id)] = { position: 0, est_wait_mins: 0 };
        });

        q.pending.forEach((job, idx) => {
            bayLoads.sort((x, y) => x - y);
            const waitMins = bayLoads[0];
            job.queue_position = idx + 1;
            job.est_wait_mins = waitMins;
            bayLoads[0] += Math.max(10, Number(job.est_minutes || 30));
            visitMetrics[Number(job.id)] = { position: idx + 1, est_wait_mins: waitMins };
        });

        bayLoads.sort((x, y) => x - y);
        q.next_wait_mins = bayLoads[0];
    }

    const counts = { pending: 0, in_progress: 0, completed: 0, ready: 0 };
    for (const q of Object.values(queues)) {
        counts.pending += q.pending.length;
        counts.in_progress += q.in_progress.length;
        counts.completed += q.completed.length;
        counts.ready += q.completed.filter((c) => !Number(c.picked_up)).length;
    }

    return {
        date,
        generated_at: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }),
        counts,
        queues,
        visit_metrics: visitMetrics,
    };
}

async function autoAssignMechanic(db, visitId) {
    const visit = await db.tableGet('service_visits', visitId);
    if (!visit) return null;

    const [allVisits, allUsers] = await Promise.all([
        db.tableAll('service_visits'),
        db.tableAll('users'),
    ]);

    const activeByMech = {};
    for (const v of allVisits) {
        if (v.assigned_mechanic_id && (v.status === 'pending' || v.status === 'in-progress')) {
            const mid = Number(v.assigned_mechanic_id);
            activeByMech[mid] = (activeByMech[mid] || 0) + 1;
        }
    }

    const mechanics = allUsers
        .filter((u) => u.role === 'mechanic' && Number(u.is_active) === 1 && u.availability !== 'off-duty')
        .map((u) => ({ ...u, active_jobs: activeByMech[Number(u.id)] || 0 }));

    if (mechanics.length === 0) return null;

    const specScore = (spec) => (spec === visit.queue_category ? 1 : spec === 'All' ? 2 : 3);
    const availScore = (av) => (av === 'available' ? 1 : 2);

    mechanics.sort((a, b) =>
        specScore(a.specialty) - specScore(b.specialty) ||
        availScore(a.availability) - availScore(b.availability) ||
        a.active_jobs - b.active_jobs ||
        Number(a.id) - Number(b.id)
    );

    const chosen = mechanics[0];
    await db.tableUpdate('service_visits', visitId, { assigned_mechanic_id: Number(chosen.id) });
    return chosen;
}

async function generateOrRefreshInvoice(db, visitId, customLabor = null, customDiscount = null) {
    const visit = await db.tableGet('service_visits', visitId);
    if (!visit) throw new Error('Visit not found for invoicing.');

    const [srv, partsLines, gstSetting, existing] = await Promise.all([
        db.tableGet('service_catalog', visit.service_id),
        db.all('SELECT * FROM job_card_parts WHERE visit_id = ?', [Number(visitId)]),
        db.getSetting('gst_rate', String(constants.GST_RATE_PERCENT)),
        db.tableFindOne('invoices', { visit_id: Number(visitId) }),
    ]);

    const partsSum = partsLines.reduce((sum, p) => sum + Number(p.total_price || 0), 0);
    const gstRate = Number(gstSetting);
    const labor = customLabor !== null && customLabor !== undefined
        ? Number(customLabor)
        : (existing ? Number(existing.labor_amount) : Number(srv?.base_price || 0));
    const discount = customDiscount !== null && customDiscount !== undefined
        ? Number(customDiscount)
        : (existing ? Number(existing.discount_amount) : 0);

    const totals = calculateGstTotals(labor, partsSum, discount, gstRate);

    if (existing) {
        const paid = Number(existing.paid_amount || 0);
        let payStatus = 'unpaid';
        if (paid >= totals.total_amount && totals.total_amount > 0) payStatus = 'paid';
        else if (paid > 0) payStatus = 'partial';

        return db.tableUpdate('invoices', existing.id, {
            ...totals,
            payment_status: payStatus,
        });
    }

    const rowMax = await db.get('SELECT COALESCE(MAX(id), 0) AS max_id FROM invoices');
    const nextSeq = Number(rowMax?.max_id || 0) + 1;
    const invNumber = `INV-${new Date().getFullYear()}-${String(nextSeq).padStart(4, '0')}`;

    return db.tableInsert('invoices', {
        invoice_number: invNumber,
        visit_id: Number(visitId),
        customer_id: Number(visit.customer_id),
        ...totals,
        paid_amount: 0,
        payment_status: 'unpaid',
        payment_method: 'Pending',
        payment_ref: '',
        issued_at: toLocalDateTimeStr(),
        paid_at: null,
    });
}

async function addPartToJobCard(db, visitId, partId, qty) {
    const qtyNum = parseInt(qty, 10);
    if (!qtyNum || qtyNum <= 0) {
        return { ok: false, error: 'Quantity must be at least 1.' };
    }

    return db.withTransaction(async () => {
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || visit.status === 'cancelled') {
            return { ok: false, error: 'Active job card not found.' };
        }
        const part = await db.tableGet('inventory_parts', partId);
        if (!part) {
            return { ok: false, error: 'Inventory part not found.' };
        }
        if (Number(part.stock_qty) < qtyNum) {
            return { ok: false, error: `Insufficient stock for ${part.part_name} (Available: ${part.stock_qty}).` };
        }

        const nowStr = toLocalDateTimeStr();
        await db.tableUpdate('inventory_parts', partId, {
            stock_qty: Number(part.stock_qty) - qtyNum,
            updated_at: nowStr,
        });

        const unitPrice = Number(part.unit_price);
        const existingLine = await db.get(
            'SELECT * FROM job_card_parts WHERE visit_id = ? AND part_id = ? LIMIT 1',
            [Number(visitId), Number(partId)]
        );
        if (existingLine) {
            const newQty = Number(existingLine.qty) + qtyNum;
            await db.tableUpdate('job_card_parts', existingLine.id, {
                qty: newQty,
                unit_price: unitPrice,
                total_price: Math.round(newQty * unitPrice * 100) / 100,
            });
        } else {
            await db.tableInsert('job_card_parts', {
                visit_id: Number(visitId),
                part_id: Number(partId),
                part_name: part.part_name,
                qty: qtyNum,
                unit_price: unitPrice,
                total_price: Math.round(qtyNum * unitPrice * 100) / 100,
                added_at: nowStr,
            });
        }

        const existingInv = await db.tableFindOne('invoices', { visit_id: Number(visitId) });
        if (existingInv) {
            await generateOrRefreshInvoice(db, visitId);
        }

        return { ok: true, message: `${qtyNum} × ${part.part_name} added and stock deducted.` };
    });
}

async function removePartFromJobCard(db, visitId, jobPartId) {
    return db.withTransaction(async () => {
        const line = await db.tableGet('job_card_parts', jobPartId);
        if (!line || Number(line.visit_id) !== Number(visitId)) {
            return { ok: false, error: 'Part line not found on job card.' };
        }
        const part = await db.tableGet('inventory_parts', line.part_id);
        if (part) {
            await db.tableUpdate('inventory_parts', part.id, {
                stock_qty: Number(part.stock_qty) + Number(line.qty),
                updated_at: toLocalDateTimeStr(),
            });
        }
        await db.tableDelete('job_card_parts', jobPartId);

        const existingInv = await db.tableFindOne('invoices', { visit_id: Number(visitId) });
        if (existingInv) {
            await generateOrRefreshInvoice(db, visitId);
        }

        return { ok: true, message: `Removed ${line.part_name} and restored ${line.qty} to inventory.` };
    });
}

async function getEnrichedQueries(db) {
    const [queries, customersList, vehiclesList, visitsList, usersList] = await Promise.all([
        db.tableAll('customer_queries'),
        db.tableAll('customers'),
        db.tableAll('vehicles'),
        db.tableAll('service_visits'),
        db.tableAll('users'),
    ]);

    const customers = new Map(customersList.map((c) => [Number(c.id), c]));
    const vehicles = new Map(vehiclesList.map((v) => [Number(v.id), v]));
    const visits = new Map(visitsList.map((sv) => [Number(sv.id), sv]));
    const users = new Map(usersList.map((u) => [Number(u.id), u]));

    return queries
        .map((q) => {
            const cust = customers.get(Number(q.customer_id)) || {};
            const veh = q.vehicle_id ? vehicles.get(Number(q.vehicle_id)) : null;
            const vis = q.visit_id ? visits.get(Number(q.visit_id)) : null;
            const mech = vis && vis.assigned_mechanic_id ? users.get(Number(vis.assigned_mechanic_id)) : null;
            return {
                ...q,
                customer_name: cust.full_name || 'Customer',
                customer_phone: cust.phone || '',
                customer_email: cust.email || '',
                plate_number: veh ? veh.plate_number : '',
                make_model: veh ? veh.make_model : '',
                token_number: vis ? vis.token_number : '',
                visit_status: vis ? vis.status : '',
                assigned_mechanic_id: vis && vis.assigned_mechanic_id ? Number(vis.assigned_mechanic_id) : null,
                assigned_mechanic_name: mech ? mech.full_name : '',
            };
        })
        .sort((a, b) => {
            const statusRank = (s) => (s === 'open' ? 1 : s === 'in-review' ? 2 : 3);
            return statusRank(a.status) - statusRank(b.status) || Number(b.id) - Number(a.id);
        });
}

module.exports = {
    generateNextToken,
    createDefaultTasksForService,
    getQueueSnapshot,
    enrichVisits,
    autoAssignMechanic,
    generateOrRefreshInvoice,
    addPartToJobCard,
    removePartFromJobCard,
    getEnrichedQueries,
};
