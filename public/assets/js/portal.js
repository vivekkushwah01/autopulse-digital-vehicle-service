/**
 * Customer Portal Client Controller (portal.html)
 * Handles Customer Auth Gate, Vehicles, Live Status Tracker,
 * Send & Track Service Queries, Notifications, Service History, and Online Appointment Booking
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    if (!A) return;

    let selectedVehicleId = null;
    let portalData = null;

    const gateEl = document.getElementById('portal-auth-gate');
    const mainEl = document.getElementById('portal-main-content');

    function renderPortal(data) {
        portalData = data;
        const c = data.customer;
        const vehicles = data.vehicles || [];
        const selVeh = data.selected_vehicle;
        selectedVehicleId = selVeh ? Number(selVeh.id) : null;

        // Customer Header
        const nameEl = document.getElementById('portal-cust-name');
        const contactEl = document.getElementById('portal-cust-contact');
        const vipBadgeEl = document.getElementById('portal-vip-badge');
        if (nameEl) nameEl.textContent = c.full_name;
        if (vipBadgeEl) vipBadgeEl.style.display = Number(c.is_vip) ? 'inline-flex' : 'none';
        if (contactEl) {
            contactEl.textContent = '📱 ' + c.phone + (c.email ? ' • ✉️ ' + c.email : '');
        }

        // Vehicle Switcher & Dropdowns
        const switcherEl = document.getElementById('portal-vehicle-switcher');
        if (switcherEl) {
            if (vehicles.length === 0) {
                switcherEl.innerHTML = '<span class="badge badge-warning">No vehicle registered yet — add one below</span>';
            } else {
                switcherEl.innerHTML =
                    '<select id="portal-veh-select" class="form-control" style="width:auto;">' +
                    vehicles.map((v) => '<option value="' + Number(v.id) + '" ' + (Number(v.id) === selectedVehicleId ? 'selected' : '') + '>' + A.esc(v.plate_number) + ' — ' + A.esc(v.make_model) + '</option>').join('') +
                    '</select>';
                document.getElementById('portal-veh-select').addEventListener('change', (e) => {
                    selectedVehicleId = Number(e.target.value);
                    loadDashboard();
                });
            }
        }

        // Populate Query Vehicle & Token selects
        const qVehSel = document.getElementById('query-vehicle-id');
        if (qVehSel) {
            const cur = qVehSel.value;
            qVehSel.innerHTML = '<option value="">-- Any / General --</option>' +
                vehicles.map((v) => '<option value="' + Number(v.id) + '">' + A.esc(v.plate_number) + ' (' + A.esc(v.make_model) + ')</option>').join('');
            if (cur) qVehSel.value = cur;
        }
        const qVisitSel = document.getElementById('query-visit-id');
        if (qVisitSel) {
            const cur = qVisitSel.value;
            qVisitSel.innerHTML = '<option value="">-- None / General Inquiry --</option>' +
                (data.all_visits || []).slice(0, 10).map((vis) => '<option value="' + Number(vis.id) + '">' + A.esc(vis.token_number) + ' — ' + A.esc(vis.plate_number) + ' (' + A.esc(vis.service_name) + ' • ' + A.esc(vis.status) + ')</option>').join('');
            if (cur) qVisitSel.value = cur;
        }

        // Populate Booking Vehicle & Service dropdowns
        const bookVehSel = document.getElementById('book-vehicle-id');
        const newVehFields = document.getElementById('book-new-vehicle-fields');
        if (bookVehSel) {
            const cur = bookVehSel.value;
            bookVehSel.innerHTML =
                vehicles.map((v) => '<option value="' + Number(v.id) + '">' + A.esc(v.plate_number) + ' — ' + A.esc(v.make_model) + ' (' + A.esc(v.vehicle_type) + ')</option>').join('') +
                '<option value="0">+ Register &amp; Book Another Vehicle Below</option>';
            if (cur && bookVehSel.querySelector('option[value="' + cur + '"]')) {
                bookVehSel.value = cur;
            }
            if (newVehFields) {
                newVehFields.style.display = (bookVehSel.value === '0' || vehicles.length === 0) ? 'grid' : 'none';
            }
        }

        const bookSrvSel = document.getElementById('book-service');
        if (bookSrvSel && bookSrvSel.options.length === 0) {
            const grouped = {};
            (data.catalog || []).forEach((s) => {
                if (!grouped[s.category]) grouped[s.category] = [];
                grouped[s.category].push(s);
            });
            bookSrvSel.innerHTML = Object.entries(grouped).map(([cat, items]) =>
                '<optgroup label="' + A.esc(cat) + '">' +
                items.map((s) => '<option value="' + Number(s.id) + '">' + A.esc(s.name) + ' (' + A.esc(s.vehicle_type) + ') — ' + A.esc(A.formatInr(s.base_price)) + ' • ' + Number(s.est_minutes) + ' mins</option>').join('') +
                '</optgroup>'
            ).join('');
        }

        // Live Status Spotlight
        const spotlightWrap = document.getElementById('portal-live-spotlight');
        if (spotlightWrap) {
            if (data.active_visit && data.active_status_info) {
                const av = data.active_visit;
                const info = data.active_status_info;
                let tasks = [];
                try { tasks = JSON.parse(av.tasks_json || '[]'); } catch { tasks = []; }
                const doneCnt = tasks.filter((t) => t.done).length;

                let html = '<div class="status-spotlight tone-' + A.esc(info.tone) + '">';
                html += '  <div class="flex-between">';
                html += '    <div>';
                html += '      <div class="flex-wrap mb-1">';
                html += '        <span class="token-pill lg">' + A.esc(av.token_number) + '</span> ';
                html += '        ' + A.statusBadgeHtml(av.status, av.pickup_ready, av.picked_up) + ' ';
                html += '        ' + A.priorityBadgeHtml(av.priority);
                html += '        <span class="text-xs text-muted"><span class="live-dot"></span> Live auto-updating</span>';
                html += '      </div>';
                html += '      <h3 style="margin:6px 0 2px;font-size:1.15rem;">' + A.esc(info.headline) + '</h3>';
                html += '      <p class="text-sm text-muted" style="margin:0;">' + A.esc(info.subtext) + '</p>';
                html += '    </div>';
                if (av.invoice_id) {
                    html += '    <a href="invoice.html?id=' + Number(av.invoice_id) + '" class="btn btn-success">🧾 Invoice (' + A.esc(A.formatInr(av.invoice_total)) + ')</a>';
                }
                html += '  </div>';
                if (tasks.length > 0) {
                    html += '  <div class="mt-2" style="border-top:1px solid rgba(15,23,42,0.1);padding-top:10px;">';
                    html += '    <div class="flex-between text-xs text-muted mb-1"><span>Digital Job Card Checklist: <strong>' + doneCnt + ' / ' + tasks.length + ' tasks complete</strong></span><span>Service: ' + A.esc(av.service_name) + '</span></div>';
                    html += '    <div class="grid grid-2" style="gap:6px;">';
                    tasks.forEach((t) => {
                        html += '      <div class="task-row ' + (t.done ? 'done' : '') + '" style="background:rgba(255,255,255,0.72);"><span class="text-sm">' + (t.done ? '✅' : '⏳') + ' ' + A.esc(t.title) + '</span></div>';
                    });
                    html += '    </div>';
                    html += '  </div>';
                }
                html += '</div>';
                spotlightWrap.innerHTML = html;
            } else {
                spotlightWrap.innerHTML = '<div class="card mb-3"><p class="text-sm text-muted" style="margin:0;">No active service token for the selected vehicle right now. Book an appointment or send a query below!</p></div>';
            }
        }

        // My Queries & Admin/Mechanic Replies
        const queriesListEl = document.getElementById('portal-queries-list');
        if (queriesListEl) {
            const qs = data.queries || [];
            if (qs.length === 0) {
                queriesListEl.innerHTML = '<p class="text-sm text-muted">You have not sent any queries yet. Use the form beside to contact our Admin &amp; Mechanics.</p>';
            } else {
                queriesListEl.innerHTML = qs.map((q) => {
                    let h = '<div class="query-card status-' + A.esc(q.status) + '">';
                    h += '  <div class="flex-between">';
                    h += '    <div class="flex-wrap">' + A.queryStatusBadgeHtml(q.status) + ' <span class="badge badge-neutral">' + A.esc(q.category) + '</span>';
                    if (q.token_number) h += ' <span class="token-pill" style="font-size:0.78rem;padding:2px 7px;">' + A.esc(q.token_number) + '</span>';
                    if (q.plate_number) h += ' <strong class="text-xs">' + A.esc(q.plate_number) + '</strong>';
                    h += '    </div>';
                    h += '    <span class="text-xs text-muted">' + A.esc(A.formatDt(q.created_at)) + '</span>';
                    h += '  </div>';
                    h += '  <strong style="display:block;margin-top:6px;">' + A.esc(q.subject) + '</strong>';
                    h += '  <div class="text-sm mt-1">' + A.esc(q.message) + '</div>';
                    if (q.reply_text) {
                        h += '  <div class="query-reply-box">';
                        h += '    <div class="text-xs text-muted"><strong>Reply by ' + A.esc(q.replied_by_name) + '</strong> <span class="badge badge-info">' + A.esc(String(q.replied_by_role || '').toUpperCase()) + '</span> • ' + A.esc(A.formatDt(q.replied_at)) + '</div>';
                        h += '    <div class="text-sm mt-1">' + A.esc(q.reply_text) + '</div>';
                        h += '  </div>';
                    } else {
                        h += '  <div class="text-xs text-muted mt-1">⏳ Visible to Admin &amp; Mechanics — awaiting reply.</div>';
                    }
                    h += '</div>';
                    return h;
                }).join('');
            }
        }

        // Notifications Inbox
        const notifEl = document.getElementById('portal-notifications-list');
        if (notifEl) {
            const notifs = data.notifications || [];
            if (notifs.length === 0) {
                notifEl.innerHTML = '<p class="text-sm text-muted">No alerts recorded yet.</p>';
            } else {
                notifEl.innerHTML = notifs.map((n) =>
                    '<div class="queue-item" style="margin-bottom:0;"><div>' +
                    '  <div class="flex-wrap">' +
                    '    <span class="badge badge-info">' + A.esc(String(n.channel).toUpperCase()) + '</span>' +
                    '    <span class="badge ' + (n.dispatch_status === 'sent' ? 'badge-success' : 'badge-warning') + '">' + A.esc(n.dispatch_status) + '</span>' +
                    '    <span class="text-xs text-muted">' + A.esc(A.formatDt(n.created_at)) + '</span>' +
                    '  </div>' +
                    '  <strong class="text-sm" style="display:block;margin-top:4px;">' + A.esc(n.subject) + '</strong>' +
                    '  <div class="text-xs text-muted">' + A.esc(n.message) + '</div>' +
                    '</div></div>'
                ).join('');
            }
        }

        // Appointments List
        const apptEl = document.getElementById('portal-appointments-list');
        if (apptEl) {
            const appts = data.appointments || [];
            if (appts.length === 0) {
                apptEl.innerHTML = '<p class="text-sm text-muted">No online appointments booked yet.</p>';
            } else {
                apptEl.innerHTML = appts.map((ap) =>
                    '<div class="queue-item" style="margin-bottom:0;"><div>' +
                    '  <div class="flex-wrap">' +
                    '    <span class="font-mono text-sm"><strong>' + A.esc(ap.booking_ref) + '</strong></span>' +
                    '    <span class="badge ' + (ap.status === 'confirmed' ? 'badge-success' : (ap.status === 'checked_in' ? 'badge-info' : 'badge-neutral')) + '">' + A.esc(ap.status.replace('_', ' ')) + '</span>' +
                    '  </div>' +
                    '  <div class="text-sm mt-1"><strong>' + A.esc(ap.service_name) + '</strong> • ' + A.esc(ap.plate_number) + '</div>' +
                    '  <div class="text-xs text-muted">' + A.esc(ap.preferred_date) + ' at ' + A.esc(ap.time_slot) + '</div>' +
                    '</div>' +
                    (ap.status === 'confirmed' ? '<button type="button" class="btn btn-outline btn-sm btn-cancel-appt" data-appt-id="' + Number(ap.id) + '">Cancel</button>' : '') +
                    '</div>'
                ).join('');
            }
        }

        // Service History Table
        const histEl = document.getElementById('portal-history-tbody');
        if (histEl) {
            const hist = data.visit_history || [];
            if (hist.length === 0) {
                histEl.innerHTML = '<tr><td colspan="5" class="text-sm text-muted">No service visits recorded for this vehicle yet.</td></tr>';
            } else {
                histEl.innerHTML = hist.map((vh) => {
                    const parts = vh.parts_used || [];
                    const partsHtml = parts.length === 0
                        ? '<span class="text-muted">None</span>'
                        : parts.map((pr) => '<div>• ' + Number(pr.qty) + '× ' + A.esc(pr.part_name) + ' (' + A.esc(A.formatInr(pr.total_price)) + ')</div>').join('');
                    const invHtml = vh.invoice_id
                        ? '<div class="mt-1"><a href="invoice.html?id=' + Number(vh.invoice_id) + '" class="btn btn-dark btn-sm">🧾 ' + A.esc(vh.invoice_number) + ' (' + A.esc(A.formatInr(vh.invoice_total)) + ')</a></div><div class="text-xs mt-1">Payment: <strong>' + A.esc(String(vh.payment_status || '').toUpperCase()) + '</strong></div>'
                        : '';
                    return '<tr>' +
                        '<td><span class="token-pill">' + A.esc(vh.token_number) + '</span><div class="text-xs text-muted mt-1">' + A.esc(A.formatDt(vh.checked_in_at)) + '</div></td>' +
                        '<td><strong>' + A.esc(vh.service_name) + '</strong>' + (vh.issues_reported ? '<div class="text-xs text-muted">Issue: ' + A.esc(vh.issues_reported) + '</div>' : '') + '</td>' +
                        '<td class="text-sm">' + (vh.mechanic_name ? '<strong>' + A.esc(vh.mechanic_name) + '</strong>' : '<span class="text-muted">Unassigned</span>') + (vh.mechanic_notes ? '<div class="text-xs text-muted">' + A.esc(vh.mechanic_notes) + '</div>' : '') + '</td>' +
                        '<td class="text-xs">' + partsHtml + '</td>' +
                        '<td><div>' + A.statusBadgeHtml(vh.status, vh.pickup_ready, vh.picked_up) + '</div>' + invHtml + '</td>' +
                        '</tr>';
                }).join('');
            }
        }
    }

    async function loadDashboard() {
        try {
            const qParam = selectedVehicleId ? '?vehicle_id=' + selectedVehicleId : '';
            const data = await A.api('/api/customer/dashboard' + qParam);
            if (gateEl) gateEl.style.display = 'none';
            if (mainEl) mainEl.style.display = 'block';
            renderPortal(data);
        } catch (err) {
            if (err && err.status === 401) {
                window.location.href = 'login.html';
                return;
            }
        }
    }

    async function loadSlots(dateStr) {
        const container = document.getElementById('appt-slots-container');
        const hiddenInput = document.getElementById('appt-time-slot');
        if (!container || !dateStr) return;
        container.innerHTML = '<div class="text-sm text-muted">Checking slot availability...</div>';
        try {
            const data = await A.api('/api/slots?date=' + encodeURIComponent(dateStr));
            const cur = hiddenInput ? hiddenInput.value : '';
            container.innerHTML = data.slots.map((s) => {
                const cls = !s.available ? 'disabled' : (cur === s.slot ? 'selected' : '');
                const lbl = s.is_past ? 'Passed' : (s.available ? s.remaining + ' spot' + (s.remaining > 1 ? 's' : '') + ' left' : 'Full');
                return '<button type="button" class="slot-pill ' + cls + '" ' + (s.available ? 'data-slot="' + A.esc(s.slot) + '"' : 'disabled') + '><strong>' + A.esc(s.display) + '</strong><span>' + A.esc(lbl) + '</span></button>';
            }).join('');

            container.querySelectorAll('[data-slot]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    container.querySelectorAll('.slot-pill').forEach((p) => p.classList.remove('selected'));
                    btn.classList.add('selected');
                    if (hiddenInput) hiddenInput.value = btn.getAttribute('data-slot');
                    const errEl = document.getElementById('appt-slot-error');
                    if (errEl) errEl.style.display = 'none';
                });
            });
        } catch {
            container.innerHTML = '<div class="text-sm text-muted">Could not load slots.</div>';
        }
    }

    // Send Customer Query Form
    const queryForm = document.getElementById('portal-query-form');
    if (queryForm) {
        queryForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(queryForm).entries());
            try {
                await A.api('/api/queries', { method: 'POST', body: payload });
                queryForm.reset();
                A.showFlash('success', 'Your query was sent! Both Admin & Mechanics can now view and reply to it.');
                loadDashboard();
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    // Add Vehicle Form
    const addVehForm = document.getElementById('portal-add-vehicle-form');
    if (addVehForm) {
        addVehForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(addVehForm).entries());
            try {
                const res = await A.api('/api/customer/vehicles', { method: 'POST', body: payload });
                addVehForm.reset();
                selectedVehicleId = Number(res.vehicle.id);
                A.showFlash('success', 'Vehicle ' + res.vehicle.plate_number + ' added to your account.');
                loadDashboard();
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    // Appointment Booking Form
    const bookVehSel = document.getElementById('book-vehicle-id');
    const newVehFields = document.getElementById('book-new-vehicle-fields');
    if (bookVehSel && newVehFields) {
        bookVehSel.addEventListener('change', () => {
            newVehFields.style.display = bookVehSel.value === '0' ? 'grid' : 'none';
        });
    }

    function toLocalYmd(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    const dateInput = document.getElementById('appt-date');
    if (dateInput) {
        const nowLocal = new Date();
        const tomorrow = new Date(nowLocal.getTime() + 86400000);
        dateInput.min = toLocalYmd(nowLocal);
        if (!dateInput.value) dateInput.value = toLocalYmd(tomorrow);
        dateInput.addEventListener('change', () => {
            const slotHidden = document.getElementById('appt-time-slot');
            if (slotHidden) slotHidden.value = '';
            loadSlots(dateInput.value);
        });
        loadSlots(dateInput.value);
    }

    const bookForm = document.getElementById('portal-book-form');
    if (bookForm) {
        bookForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const slotHidden = document.getElementById('appt-time-slot');
            if (!slotHidden || !slotHidden.value) {
                const errEl = document.getElementById('appt-slot-error');
                if (errEl) errEl.style.display = 'block';
                return;
            }
            const payload = Object.fromEntries(new FormData(bookForm).entries());
            try {
                const res = await A.api('/api/appointments', { method: 'POST', body: payload });
                bookForm.reset();
                if (dateInput) {
                    dateInput.value = toLocalYmd(new Date(Date.now() + 86400000));
                    loadSlots(dateInput.value);
                }
                if (slotHidden) slotHidden.value = '';
                A.showFlash('success', 'Appointment confirmed! Booking Ref: ' + res.appointment.booking_ref);
                loadDashboard();
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    // Cancel Appointment Click Delegation
    document.addEventListener('click', async (e) => {
        const btn = e.target.closest('.btn-cancel-appt');
        if (!btn) return;
        if (!window.confirm('Cancel this appointment?')) return;
        const id = btn.getAttribute('data-appt-id');
        try {
            await A.api('/api/appointments/' + id + '/cancel', { method: 'POST' });
            A.showFlash('info', 'Appointment cancelled.');
            loadDashboard();
        } catch (err) {
            A.showFlash('error', err.message);
        }
    });

    // Init
    A.hydrateSessionNav().then((auth) => {
        if (auth.user && auth.user.role !== 'user') {
            A.showFlash('info', 'Signed in as ' + auth.user.role + '. Customer Portal requires a Customer (User) account.');
            if (gateEl) gateEl.style.display = 'block';
            if (mainEl) mainEl.style.display = 'none';
            return;
        }
        loadDashboard();
        setInterval(() => {
            if (mainEl && mainEl.style.display !== 'none') loadDashboard();
        }, 8000);
    });
})();
