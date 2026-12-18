/**
 * Express REST API Routes
 * Includes:
 * - Separate Customer (User), Mechanic & Admin Registration + Login
 * - Full CRUD Endpoints on `users` table (`/api/users`)
 * - Public Live Queue, Quick Lookup & Appointment Slots
 * - Logged-in Customer Portal, Vehicles, Appointments & Queries
 * - Admin Dashboard & Mechanic Dashboard (both viewing & replying to Customer Queries)
 * - Digital Job Cards, Inventory & 18% GST Invoicing
 */

'use strict';

const express = require('express');
const constants = require('../config/constants');
const {
    hashPassword,
    verifyPassword,
    generateSessionToken,
    buildSessionCookie,
    clearSessionCookie,
    getCurrentAuth,
} = require('./security');
const {
    toLocalDateStr,
    toLocalDateTimeStr,
    formatInr,
    formatMinutes,
    normalizePhoneLast10,
    normalizePlate,
    customerLiveStatusInfo,
    getAvailableSlots,
} = require('./helpers');
const {
    generateNextToken,
    createDefaultTasksForService,
    getQueueSnapshot,
    enrichVisits,
    autoAssignMechanic,
    generateOrRefreshInvoice,
    addPartToJobCard,
    removePartFromJobCard,
    getEnrichedQueries,
} = require('./queueEngine');
const { dispatchCustomerNotifications } = require('./notifier');

function sanitizeUser(user) {
    if (!user) return null;
    return {
        id: Number(user.id),
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        phone: user.phone || '',
        email: user.email || '',
        specialty: user.specialty || 'All',
        availability: user.availability || 'available',
        is_active: Number(user.is_active ?? 1),
        created_at: user.created_at || '',
    };
}

function redirectForRole(role) {
    if (role === 'admin') return 'admin.html';
    if (role === 'mechanic') return 'mechanic.html';
    return 'index.html';
}

function canEditVisit(user, visit) {
    if (!user || !visit) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'mechanic') return Number(visit.assigned_mechanic_id) === Number(user.id);
    return false;
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createApiRouter(db) {
    const router = express.Router();

    async function createSessionCookieForUser(userId) {
        const token = generateSessionToken();
        const expDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        await db.sessionSet(token, userId, toLocalDateTimeStr(expDate));
        return buildSessionCookie(token);
    }

    async function ensureCustomerForUser(user) {
        const customers = await db.tableAll('customers');
        let customer = customers.find((c) => Number(c.user_id) === Number(user.id));
        if (customer) return customer;

        const phone10 = normalizePhoneLast10(user.phone || '');
        if (phone10.length >= 8) {
            customer = customers.find((c) => normalizePhoneLast10(c.phone) === phone10);
            if (customer) {
                return db.tableUpdate('customers', customer.id, { user_id: Number(user.id) });
            }
        }

        return db.tableInsert('customers', {
            user_id: Number(user.id),
            full_name: user.full_name,
            phone: user.phone || '',
            email: user.email || '',
            is_vip: 0,
            address: '',
            created_at: toLocalDateTimeStr(),
        });
    }

    // Attach currentUser helper onto req
    router.use(asyncHandler(async (req, res, next) => {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        const auth = await getCurrentAuth(db, req, toLocalDateTimeStr);
        req.auth = auth;
        req.currentUser = auth ? auth.user : null;
        next();
    }));

    // ---------- Unified Auth & Mobile-Number Registration (User & Mechanic Only) ----------
    router.get('/auth/me', asyncHandler(async (req, res) => {
        const customer = req.currentUser && req.currentUser.role === 'user'
            ? await ensureCustomerForUser(req.currentUser)
            : null;
        res.json({ ok: true, user: sanitizeUser(req.currentUser), customer });
    }));

    router.post('/auth/logout', asyncHandler(async (req, res) => {
        if (req.auth) await db.sessionDelete(req.auth.token);
        res.set('Set-Cookie', clearSessionCookie()).json({ ok: true });
    }));

    router.post('/auth/login', asyncHandler(async (req, res) => {
        const body = req.body || {};
        const identifier = String(body.identifier || body.username || '').trim();
        const password = String(body.password || '');

        if (!identifier || !password) {
            return res.status(400).json({ ok: false, error: 'Login ID (mobile number or admin) and password are required.' });
        }

        const idLower = identifier.toLowerCase();
        const idPhone10 = normalizePhoneLast10(identifier);
        const users = (await db.tableAll('users')).filter((u) => Number(u.is_active) === 1);
        const user = users.find((u) =>
            u.username.toLowerCase() === idLower ||
            (u.email && u.email.toLowerCase() === idLower) ||
            (idPhone10.length >= 8 && normalizePhoneLast10(u.phone) === idPhone10)
        );

        if (!user || !verifyPassword(password, user.password_hash)) {
            return res.status(401).json({ ok: false, error: 'Invalid login ID or password.' });
        }

        const cookie = await createSessionCookieForUser(user.id);
        res.set('Set-Cookie', cookie).json({
            ok: true,
            user: sanitizeUser(user),
            redirect: redirectForRole(user.role),
        });
    }));

    router.post('/auth/register', asyncHandler(async (req, res) => {
        const body = req.body || {};
        const role = String(body.role || body.account_type || 'user').trim();
        const fullName = String(body.full_name || '').trim();
        const phone = String(body.phone || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const address = String(body.address || '').trim();
        const specialty = String(body.specialty || 'Servicing').trim();
        const plateRaw = String(body.plate_number || '').trim();
        const vehicleType = String(body.vehicle_type || 'Hatchback / Sedan').trim();
        const makeModel = String(body.make_model || '').trim();

        if (!['user', 'mechanic'].includes(role)) {
            return res.status(403).json({ ok: false, error: 'Only Customer (User) and Mechanic accounts can register here.' });
        }

        const phone10 = normalizePhoneLast10(phone);
        if (!fullName || phone10.length < 10 || password.length < 6) {
            return res.status(400).json({ ok: false, error: 'Full name, 10-digit mobile number, and password (min 6 chars) are required.' });
        }

        if (role === 'mechanic' && !['All', ...Object.keys(constants.QUEUE_CATEGORIES)].includes(specialty)) {
            return res.status(400).json({ ok: false, error: 'Invalid mechanic specialty.' });
        }

        const allUsers = await db.tableAll('users');
        if (allUsers.some((u) => u.username.toLowerCase() === phone10 || normalizePhoneLast10(u.phone) === phone10)) {
            return res.status(409).json({ ok: false, error: 'An account with this mobile number already exists. Please sign in.' });
        }
        if (email && allUsers.some((u) => u.email && u.email.toLowerCase() === email)) {
            return res.status(409).json({ ok: false, error: 'Email address is already registered.' });
        }

        const created = await db.withTransaction(async () => {
            const newUser = await db.tableInsert('users', {
                username: phone10,
                password_hash: hashPassword(password),
                full_name: fullName,
                role,
                phone: phone10,
                email,
                specialty: role === 'mechanic' ? specialty : 'All',
                availability: 'available',
                is_active: 1,
            });

            if (role === 'user') {
                const existingCustomers = await db.tableAll('customers');
                let cust = existingCustomers.find((c) => normalizePhoneLast10(c.phone) === phone10);
                if (cust) {
                    cust = await db.tableUpdate('customers', cust.id, {
                        user_id: Number(newUser.id),
                        full_name: fullName,
                        email: email || cust.email,
                        address: address || cust.address,
                    });
                } else {
                    cust = await db.tableInsert('customers', {
                        user_id: Number(newUser.id),
                        full_name: fullName,
                        phone: phone10,
                        email,
                        is_vip: 0,
                        address,
                    });
                }

                const plate = normalizePlate(plateRaw);
                if (plate && makeModel) {
                    const vehicles = await db.tableAll('vehicles');
                    if (!vehicles.some((v) => normalizePlate(v.plate_number) === plate)) {
                        await db.tableInsert('vehicles', {
                            customer_id: Number(cust.id),
                            plate_number: plate,
                            vehicle_type: constants.VEHICLE_TYPES.includes(vehicleType) ? vehicleType : 'Hatchback / Sedan',
                            make_model: makeModel,
                            model_year: body.model_year ? Number(body.model_year) : null,
                            color: String(body.color || '').trim(),
                            odometer_km: Number(body.odometer_km || 0),
                        });
                    }
                }
            }

            return newUser;
        });

        const cookie = await createSessionCookieForUser(created.id);
        res.status(201).set('Set-Cookie', cookie).json({
            ok: true,
            user: sanitizeUser(created),
            redirect: redirectForRole(created.role),
        });
    }));

    // Require login for ALL remaining API endpoints
    router.use((req, res, next) => {
        if (!req.currentUser) {
            return res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
        }
        next();
    });

    // ---------- Express CRUD Endpoints for `users` Table ----------
    router.get('/users', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const users = (await db.tableAll('users')).map(sanitizeUser);
        res.json({ ok: true, users });
    }));

    router.get('/users/:id', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const targetId = Number(req.params.id);
        if (req.currentUser.role !== 'admin' && Number(req.currentUser.id) !== targetId) {
            return res.status(403).json({ ok: false, error: 'Permission denied.' });
        }
        const user = await db.tableGet('users', targetId);
        if (!user) return res.status(404).json({ ok: false, error: 'User not found.' });
        res.json({ ok: true, user: sanitizeUser(user) });
    }));

    router.post('/users', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const body = req.body || {};
        const username = String(body.username || '').trim().toLowerCase();
        const fullName = String(body.full_name || '').trim();
        const password = String(body.password || '');
        const role = ['user', 'mechanic', 'admin'].includes(body.role) ? body.role : 'user';
        if (!username || !fullName || password.length < 6) {
            return res.status(400).json({ ok: false, error: 'Username, full_name, and password (min 6 chars) are required.' });
        }
        if (await db.tableFindOne('users', { username })) {
            return res.status(409).json({ ok: false, error: 'Username already exists.' });
        }
        const created = await db.tableInsert('users', {
            username,
            password_hash: hashPassword(password),
            full_name: fullName,
            role,
            phone: String(body.phone || '').trim(),
            email: String(body.email || '').trim().toLowerCase(),
            specialty: String(body.specialty || 'All').trim(),
            availability: ['available', 'busy', 'off-duty'].includes(body.availability) ? body.availability : 'available',
            is_active: body.is_active === undefined ? 1 : (body.is_active ? 1 : 0),
        });
        res.status(201).json({ ok: true, user: sanitizeUser(created) });
    }));

    router.put('/users/:id', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const targetId = Number(req.params.id);
        const existing = await db.tableGet('users', targetId);
        if (!existing) return res.status(404).json({ ok: false, error: 'User not found.' });

        const body = req.body || {};
        const patch = {};
        if (body.full_name !== undefined) patch.full_name = String(body.full_name).trim();
        if (body.phone !== undefined) patch.phone = String(body.phone).trim();
        if (body.email !== undefined) patch.email = String(body.email).trim().toLowerCase();
        if (body.role && ['user', 'mechanic', 'admin'].includes(body.role)) patch.role = body.role;
        if (body.specialty && ['All', ...Object.keys(constants.QUEUE_CATEGORIES)].includes(body.specialty)) patch.specialty = body.specialty;
        if (body.availability && ['available', 'busy', 'off-duty'].includes(body.availability)) patch.availability = body.availability;
        if (body.is_active !== undefined && targetId !== Number(req.currentUser.id)) patch.is_active = body.is_active ? 1 : 0;
        if (body.password && String(body.password).length >= 6) patch.password_hash = hashPassword(String(body.password));

        const updated = await db.tableUpdate('users', targetId, patch);
        res.json({ ok: true, user: sanitizeUser(updated) });
    }));

    router.delete('/users/:id', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const targetId = Number(req.params.id);
        if (targetId === Number(req.currentUser.id)) {
            return res.status(400).json({ ok: false, error: 'Cannot delete the currently signed-in admin account.' });
        }
        const deleted = await db.tableDelete('users', targetId);
        if (!deleted) return res.status(404).json({ ok: false, error: 'User not found.' });
        res.json({ ok: true });
    }));

    // ---------- Public Queue & Appointment Slots ----------
    router.get('/queue', asyncHandler(async (req, res) => {
        const snapshot = await getQueueSnapshot(db);
        const lookupQuery = String(req.query.lookup || '').trim();
        let lookup = null;

        if (lookupQuery) {
            const normToken = lookupQuery.toUpperCase();
            const normPlate = normalizePlate(lookupQuery);
            const today = toLocalDateStr();
            const rawToday = await db.all("SELECT * FROM service_visits WHERE token_date = ? AND status != 'cancelled' ORDER BY id DESC", [today]);
            const candidates = await enrichVisits(db, rawToday);

            const match = candidates.find(
                (v) => v.token_number.toUpperCase() === normToken || normalizePlate(v.plate_number) === normPlate
            );
            if (match) {
                const m = snapshot.visit_metrics[Number(match.id)] || { position: null, est_wait_mins: null };
                lookup = {
                    query: lookupQuery,
                    found: true,
                    visit: {
                        token_number: match.token_number,
                        status: match.status,
                        pickup_ready: Number(match.pickup_ready),
                        picked_up: Number(match.picked_up),
                        priority: match.priority,
                        plate_number: match.plate_number,
                        make_model: match.make_model,
                        service_name: match.service_name,
                    },
                    status_info: customerLiveStatusInfo(match, m.position > 0 ? m.position : null, m.est_wait_mins),
                };
            } else {
                lookup = { query: lookupQuery, found: false, visit: null, status_info: null };
            }
        }

        for (const q of Object.values(snapshot.queues)) {
            for (const bucket of ['in_progress', 'pending', 'completed']) {
                q[bucket] = q[bucket].map((item) => ({
                    id: Number(item.id),
                    token_number: item.token_number,
                    queue_category: item.queue_category,
                    priority: item.priority,
                    status: item.status,
                    picked_up: Number(item.picked_up),
                    plate_number: item.plate_number,
                    make_model: item.make_model,
                    service_name: item.service_name,
                    mechanic_name: item.mechanic_name || '',
                    remaining_mins: item.remaining_mins || 0,
                    queue_position: item.queue_position || 0,
                    est_wait_mins: item.est_wait_mins || 0,
                }));
            }
        }

        const catalog = (await db.tableAll('service_catalog'))
            .filter((s) => Number(s.is_active) === 1)
            .sort((a, b) => a.category.localeCompare(b.category) || Number(a.base_price) - Number(b.base_price))
            .map((s) => ({
                ...s,
                formatted_price: formatInr(s.base_price),
                formatted_duration: formatMinutes(s.est_minutes),
            }));

        const settings = await db.getAllSettings();
        res.json({
            ok: true,
            station_name: settings.station_name || constants.APP_SHORT_NAME,
            station_address: settings.station_address || '',
            station_phone: settings.station_phone || '',
            station_email: settings.station_email || '',
            station_gstin: settings.station_gstin || '',
            currency_symbol: constants.CURRENCY_SYMBOL,
            user: sanitizeUser(req.currentUser),
            snapshot,
            lookup,
            catalog,
        });
    }));

    router.get('/slots', asyncHandler(async (req, res) => {
        const dateStr = String(req.query.date || toLocalDateStr()).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            return res.status(400).json({ ok: false, error: 'Invalid date format (expected YYYY-MM-DD).' });
        }
        const slots = await getAvailableSlots(db, dateStr);
        res.json({ ok: true, date: dateStr, slots });
    }));

    // ---------- Logged-In Customer Portal ----------
    router.get('/customer/dashboard', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'user') {
            return res.status(401).json({ ok: false, error: 'Customer login required.' });
        }
        const customer = await ensureCustomerForUser(req.currentUser);
        const vehicles = await db.all('SELECT * FROM vehicles WHERE customer_id = ? ORDER BY id ASC', [Number(customer.id)]);
        const selectedVehId = Number(req.query.vehicle_id || (vehicles[0]?.id || 0));
        const selectedVehicle = vehicles.find((v) => Number(v.id) === selectedVehId) || vehicles[0] || null;

        const [snapshot, rawMyVisits, allCatalog, myAppts, myNotifs, enrichedQueries] = await Promise.all([
            getQueueSnapshot(db),
            db.all('SELECT * FROM service_visits WHERE customer_id = ? ORDER BY id DESC', [Number(customer.id)]),
            db.tableAll('service_catalog'),
            db.all('SELECT * FROM appointments WHERE customer_id = ? ORDER BY id DESC', [Number(customer.id)]),
            db.all('SELECT * FROM notifications WHERE customer_id = ? ORDER BY id DESC LIMIT 20', [Number(customer.id)]),
            getEnrichedQueries(db),
        ]);

        const allMyVisits = await enrichVisits(db, rawMyVisits);
        const vehicleVisits = selectedVehicle
            ? allMyVisits.filter((v) => Number(v.vehicle_id) === Number(selectedVehicle.id))
            : allMyVisits;

        const activeVisit = vehicleVisits.find((v) => v.status !== 'cancelled') || null;
        let activeStatusInfo = null;
        if (activeVisit) {
            const m = snapshot.visit_metrics[Number(activeVisit.id)] || { position: null, est_wait_mins: null };
            activeStatusInfo = customerLiveStatusInfo(activeVisit, m.position > 0 ? m.position : null, m.est_wait_mins);
        }

        const catalogById = new Map(allCatalog.map((s) => [Number(s.id), s]));
        const vehiclesById = new Map(vehicles.map((v) => [Number(v.id), v]));
        const appointments = myAppts.map((a) => ({
            ...a,
            plate_number: vehiclesById.get(Number(a.vehicle_id))?.plate_number || '',
            make_model: vehiclesById.get(Number(a.vehicle_id))?.make_model || '',
            service_name: catalogById.get(Number(a.service_id))?.name || '',
        }));

        const queries = enrichedQueries.filter((q) => Number(q.customer_id) === Number(customer.id));
        const activeCatalog = allCatalog
            .filter((s) => Number(s.is_active) === 1)
            .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

        res.json({
            ok: true,
            user: sanitizeUser(req.currentUser),
            customer,
            vehicles,
            selected_vehicle: selectedVehicle,
            active_visit: activeVisit,
            active_status_info: activeStatusInfo,
            visit_history: vehicleVisits,
            all_visits: allMyVisits,
            appointments,
            notifications: myNotifs,
            queries,
            catalog: activeCatalog,
        });
    }));

    router.post('/customer/vehicles', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'user') {
            return res.status(401).json({ ok: false, error: 'Customer login required.' });
        }
        const customer = await ensureCustomerForUser(req.currentUser);
        const body = req.body || {};
        const plate = normalizePlate(body.plate_number);
        const makeModel = String(body.make_model || '').trim();
        const vehicleType = String(body.vehicle_type || 'Hatchback / Sedan').trim();

        if (!plate || !makeModel) {
            return res.status(400).json({ ok: false, error: 'Registration plate and vehicle make/model are required.' });
        }
        const existingVehs = await db.tableAll('vehicles');
        if (existingVehs.some((v) => normalizePlate(v.plate_number) === plate)) {
            return res.status(409).json({ ok: false, error: `Vehicle plate ${plate} is already registered.` });
        }
        const vehicle = await db.tableInsert('vehicles', {
            customer_id: Number(customer.id),
            plate_number: plate,
            vehicle_type: constants.VEHICLE_TYPES.includes(vehicleType) ? vehicleType : 'Hatchback / Sedan',
            make_model: makeModel,
            model_year: body.model_year ? Number(body.model_year) : null,
            color: String(body.color || '').trim(),
            odometer_km: Number(body.odometer_km || 0),
        });
        res.status(201).json({ ok: true, vehicle });
    }));

    router.post('/appointments', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'user') {
            return res.status(401).json({ ok: false, error: 'Please sign in as a customer to book an appointment.' });
        }
        const customer = await ensureCustomerForUser(req.currentUser);
        const body = req.body || {};
        const serviceId = Number(body.service_id || 0);
        const prefDate = String(body.preferred_date || '').trim();
        const timeSlot = String(body.time_slot || '').trim();
        const notes = String(body.notes || '').trim();
        let vehicleId = Number(body.vehicle_id || 0);

        if (!serviceId || !prefDate || !timeSlot) {
            return res.status(400).json({ ok: false, error: 'Service, date, and time slot are required.' });
        }

        const booked = await db.withTransaction(async () => {
            const slots = await getAvailableSlots(db, prefDate);
            if (!slots.find((s) => s.slot === timeSlot && s.available)) {
                throw new Error('Selected time slot is no longer available.');
            }
            const service = await db.tableGet('service_catalog', serviceId);
            if (!service || Number(service.is_active) !== 1) throw new Error('Selected service is unavailable.');

            if (vehicleId > 0) {
                const veh = await db.tableGet('vehicles', vehicleId);
                if (!veh || Number(veh.customer_id) !== Number(customer.id)) {
                    throw new Error('Selected vehicle not found on your account.');
                }
            } else {
                const plate = normalizePlate(body.plate_number);
                const makeModel = String(body.make_model || '').trim();
                const vType = String(body.vehicle_type || 'Hatchback / Sedan').trim();
                if (!plate || !makeModel) throw new Error('Please choose a vehicle or enter plate and make/model.');
                const existingVeh = (await db.tableAll('vehicles')).find((v) => normalizePlate(v.plate_number) === plate);
                if (existingVeh) {
                    if (Number(existingVeh.customer_id) !== Number(customer.id)) {
                        throw new Error(`Plate ${plate} is registered under another account.`);
                    }
                    vehicleId = Number(existingVeh.id);
                } else {
                    const createdVeh = await db.tableInsert('vehicles', {
                        customer_id: Number(customer.id),
                        plate_number: plate,
                        vehicle_type: vType,
                        make_model: makeModel,
                        odometer_km: 0,
                    });
                    vehicleId = Number(createdVeh.id);
                }
            }

            const vehObj = await db.tableGet('vehicles', vehicleId);
            const refSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
            const bookingRef = `APT-${prefDate.replace(/-/g, '').slice(2)}-${refSuffix}`;
            const ap = await db.tableInsert('appointments', {
                booking_ref: bookingRef,
                customer_id: Number(customer.id),
                vehicle_id: vehicleId,
                service_id: serviceId,
                preferred_date: prefDate,
                time_slot: timeSlot,
                notes,
                status: 'confirmed',
            });
            return { ap, service, vehObj };
        });

        const stationName = await db.getSetting('station_name', constants.APP_SHORT_NAME);
        const msg = `${stationName}: Appointment ${booked.ap.booking_ref} CONFIRMED for ${booked.vehObj.plate_number} (${booked.service.name}) on ${prefDate} (${timeSlot}).`;
        await dispatchCustomerNotifications(db, customer.id, null, `Appointment Confirmed - ${booked.ap.booking_ref}`, msg);

        res.status(201).json({ ok: true, appointment: booked.ap });
    }));

    router.post('/appointments/:id/cancel', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const apptId = Number(req.params.id);
        const ap = await db.tableGet('appointments', apptId);
        if (!ap) return res.status(404).json({ ok: false, error: 'Appointment not found.' });

        if (req.currentUser.role === 'user') {
            const customer = await ensureCustomerForUser(req.currentUser);
            if (Number(ap.customer_id) !== Number(customer.id)) {
                return res.status(403).json({ ok: false, error: 'Access denied.' });
            }
        } else if (req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Access denied.' });
        }

        if (ap.status !== 'confirmed') {
            return res.status(400).json({ ok: false, error: 'Only confirmed appointments can be cancelled.' });
        }
        await db.tableUpdate('appointments', apptId, { status: 'cancelled' });
        res.json({ ok: true });
    }));

    // ---------- Customer Queries (Visible on User, Admin & Mechanic Dashboards) ----------
    router.get('/queries', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const all = await getEnrichedQueries(db);
        if (req.currentUser.role === 'user') {
            const customer = await ensureCustomerForUser(req.currentUser);
            return res.json({ ok: true, queries: all.filter((q) => Number(q.customer_id) === Number(customer.id)) });
        }
        if (req.currentUser.role === 'mechanic') {
            return res.json({
                ok: true,
                queries: all.map((q) => ({ ...q, assigned_to_me: Number(q.assigned_mechanic_id) === Number(req.currentUser.id) })),
            });
        }
        res.json({ ok: true, queries: all });
    }));

    router.post('/queries', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'user') {
            return res.status(401).json({ ok: false, error: 'Please sign in as a customer to submit a query.' });
        }
        const customer = await ensureCustomerForUser(req.currentUser);
        const body = req.body || {};
        const category = String(body.category || 'General Question').trim();
        const subject = String(body.subject || '').trim();
        const message = String(body.message || '').trim();
        const vehicleId = body.vehicle_id ? Number(body.vehicle_id) : null;
        const visitId = body.visit_id ? Number(body.visit_id) : null;

        if (!subject || !message) {
            return res.status(400).json({ ok: false, error: 'Query subject and message are required.' });
        }
        if (vehicleId) {
            const veh = await db.tableGet('vehicles', vehicleId);
            if (!veh || Number(veh.customer_id) !== Number(customer.id)) {
                return res.status(403).json({ ok: false, error: 'Invalid vehicle selected.' });
            }
        }
        if (visitId) {
            const vis = await db.tableGet('service_visits', visitId);
            if (!vis || Number(vis.customer_id) !== Number(customer.id)) {
                return res.status(403).json({ ok: false, error: 'Invalid service token selected.' });
            }
        }

        const query = await db.tableInsert('customer_queries', {
            customer_id: Number(customer.id),
            user_id: Number(req.currentUser.id),
            vehicle_id: vehicleId,
            visit_id: visitId,
            category: constants.QUERY_CATEGORIES.includes(category) ? category : 'General Question',
            subject,
            message,
            status: 'open',
            reply_text: '',
            replied_by_user_id: null,
            replied_by_name: '',
            replied_by_role: '',
            replied_at: null,
        });
        res.status(201).json({ ok: true, query });
    }));

    router.post('/queries/:id/reply', asyncHandler(async (req, res) => {
        if (!req.currentUser || !['admin', 'mechanic'].includes(req.currentUser.role)) {
            return res.status(403).json({ ok: false, error: 'Only Admin or Mechanic staff can reply to customer queries.' });
        }
        const queryId = Number(req.params.id);
        const existing = await db.tableGet('customer_queries', queryId);
        if (!existing) return res.status(404).json({ ok: false, error: 'Customer query not found.' });

        const body = req.body || {};
        const replyText = String(body.reply_text || '').trim();
        const status = String(body.status || 'resolved').trim();
        if (!['open', 'in-review', 'resolved'].includes(status)) {
            return res.status(400).json({ ok: false, error: 'Invalid query status.' });
        }
        if (!replyText && status === 'resolved' && !existing.reply_text) {
            return res.status(400).json({ ok: false, error: 'Please enter a reply message before resolving.' });
        }

        const nowStr = toLocalDateTimeStr();
        const updated = await db.tableUpdate('customer_queries', queryId, {
            status,
            reply_text: replyText || existing.reply_text,
            replied_by_user_id: replyText ? Number(req.currentUser.id) : existing.replied_by_user_id,
            replied_by_name: replyText ? req.currentUser.full_name : existing.replied_by_name,
            replied_by_role: replyText ? req.currentUser.role : existing.replied_by_role,
            replied_at: replyText ? nowStr : existing.replied_at,
        });

        if (replyText) {
            const stationName = await db.getSetting('station_name', constants.APP_SHORT_NAME);
            const msg = `${stationName}: Reply from ${req.currentUser.full_name} (${req.currentUser.role}) on your query "${existing.subject}": ${replyText}`;
            await dispatchCustomerNotifications(db, existing.customer_id, existing.visit_id, `Query Reply: ${existing.subject}`, msg);
        }

        res.json({ ok: true, query: updated });
    }));

    // ---------- Admin Dashboard ----------
    router.get('/admin/dashboard', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }

        const [
            snapshot,
            rawVisits,
            allUsers,
            allCustomers,
            rawVehicles,
            rawCatalog,
            rawInventory,
            rawAppointments,
            rawInvoices,
            queries,
            rawNotifs,
            settings,
        ] = await Promise.all([
            getQueueSnapshot(db),
            db.all("SELECT * FROM service_visits WHERE status != 'cancelled' ORDER BY id DESC"),
            db.tableAll('users'),
            db.tableAll('customers'),
            db.all('SELECT * FROM vehicles ORDER BY id DESC'),
            db.tableAll('service_catalog'),
            db.tableAll('inventory_parts'),
            db.tableAll('appointments'),
            db.tableAll('invoices'),
            getEnrichedQueries(db),
            db.all('SELECT * FROM notifications ORDER BY id DESC LIMIT 25'),
            db.getAllSettings(),
        ]);

        const today = toLocalDateStr();
        const allVisits = await enrichVisits(db, rawVisits);

        const activeByMech = {};
        for (const v of allVisits) {
            if (v.assigned_mechanic_id && (v.status === 'pending' || v.status === 'in-progress')) {
                activeByMech[Number(v.assigned_mechanic_id)] = (activeByMech[Number(v.assigned_mechanic_id)] || 0) + 1;
            }
        }

        const mechanics = allUsers
            .filter((u) => u.role === 'mechanic' && Number(u.is_active) === 1)
            .map((m) => ({ ...sanitizeUser(m), active_jobs: activeByMech[Number(m.id)] || 0 }));

        const customersById = new Map(allCustomers.map((c) => [Number(c.id), c]));
        const vehicles = rawVehicles.map((v) => {
            const c = customersById.get(Number(v.customer_id)) || {};
            return { ...v, customer_name: c.full_name || '', customer_phone: c.phone || '', is_vip: Number(c.is_vip || 0) };
        });

        const catalog = rawCatalog.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
        const inventory = rawInventory.sort((a, b) => {
            const aLow = Number(a.stock_qty) <= Number(a.min_threshold) ? 0 : 1;
            const bLow = Number(b.stock_qty) <= Number(b.min_threshold) ? 0 : 1;
            return aLow - bLow || a.part_name.localeCompare(b.part_name);
        });
        const lowStockCount = inventory.filter((p) => Number(p.stock_qty) <= Number(p.min_threshold)).length;

        const vehiclesById = new Map(vehicles.map((v) => [Number(v.id), v]));
        const catalogById = new Map(catalog.map((s) => [Number(s.id), s]));
        const appointments = rawAppointments.map((a) => {
            const c = customersById.get(Number(a.customer_id)) || {};
            const veh = vehiclesById.get(Number(a.vehicle_id)) || {};
            const srv = catalogById.get(Number(a.service_id)) || {};
            return {
                ...a,
                customer_name: c.full_name || '',
                customer_phone: c.phone || '',
                is_vip: Number(c.is_vip || 0),
                plate_number: veh.plate_number || '',
                make_model: veh.make_model || '',
                service_name: srv.name || '',
                category: srv.category || '',
            };
        }).sort((a, b) => {
            const rank = (s) => (s === 'confirmed' ? 1 : s === 'checked_in' ? 2 : 3);
            return rank(a.status) - rank(b.status) || a.preferred_date.localeCompare(b.preferred_date);
        });

        const visitsById = new Map(allVisits.map((v) => [Number(v.id), v]));
        const invoices = rawInvoices.map((inv) => {
            const vis = visitsById.get(Number(inv.visit_id)) || {};
            const c = customersById.get(Number(inv.customer_id)) || {};
            return {
                ...inv,
                token_number: vis.token_number || '',
                plate_number: vis.plate_number || '',
                make_model: vis.make_model || '',
                customer_name: c.full_name || '',
            };
        }).sort((a, b) => {
            const r = (s) => (s === 'unpaid' ? 1 : s === 'partial' ? 2 : 3);
            return r(a.payment_status) - r(b.payment_status) || Number(b.id) - Number(a.id);
        });

        const todayRevenue = invoices
            .filter((i) => String(i.issued_at || '').startsWith(today))
            .reduce((sum, i) => sum + Number(i.paid_amount || 0), 0);

        const openQueriesCount = queries.filter((q) => q.status !== 'resolved').length;
        const notifications = rawNotifs.map((n) => ({
            ...n,
            customer_name: customersById.get(Number(n.customer_id))?.full_name || '',
        }));
        const staffRoster = allUsers.filter((u) => u.role === 'admin' || u.role === 'mechanic').map(sanitizeUser);

        res.json({
            ok: true,
            user: sanitizeUser(req.currentUser),
            kpis: {
                ...snapshot.counts,
                low_stock_count: lowStockCount,
                today_revenue: todayRevenue,
                open_queries_count: openQueriesCount,
            },
            snapshot,
            mechanics,
            vehicles,
            appointments,
            job_cards: allVisits.slice(0, 30),
            inventory,
            catalog,
            invoices,
            unbilled_visits: allVisits.filter((v) => !v.invoice_id),
            queries,
            notifications,
            settings,
            staff_roster: staffRoster,
        });
    }));

    router.post('/admin/checkin', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const body = req.body || {};
        const existingVehicleId = Number(body.existing_vehicle_id || 0);
        const serviceId = Number(body.service_id || 0);
        let priority = String(body.priority || 'normal');
        if (!Object.prototype.hasOwnProperty.call(constants.PRIORITY_LEVELS, priority)) priority = 'normal';
        const reason = String(body.reason_for_visit || '').trim();
        const issues = String(body.issues_reported || '').trim();
        const assignMode = String(body.mechanic_assign || 'auto');

        const service = await db.tableGet('service_catalog', serviceId);
        if (!service || Number(service.is_active) !== 1) {
            return res.status(400).json({ ok: false, error: 'Please select an active service.' });
        }

        const result = await db.withTransaction(async () => {
            let customerId = 0;
            let vehicleId = 0;
            let plate = '';
            let makeModel = '';

            if (existingVehicleId > 0) {
                const veh = await db.tableGet('vehicles', existingVehicleId);
                if (!veh) throw new Error('Selected vehicle not found.');
                const cust = await db.tableGet('customers', veh.customer_id);
                customerId = Number(veh.customer_id);
                vehicleId = Number(veh.id);
                plate = veh.plate_number;
                makeModel = veh.make_model;
                if (priority === 'normal' && cust && Number(cust.is_vip)) priority = 'vip';
            } else {
                const fullName = String(body.full_name || '').trim();
                const phone = String(body.phone || '').trim();
                const email = String(body.email || '').trim();
                const isVip = body.is_vip ? 1 : 0;
                plate = normalizePlate(body.plate_number);
                const vehicleType = String(body.vehicle_type || 'Hatchback / Sedan');
                makeModel = String(body.make_model || '').trim();
                const odometer = Number(body.odometer_km || 0);
                const color = String(body.color || '').trim();

                if (!fullName || !phone || !plate || !makeModel) {
                    throw new Error('Customer name, phone, plate number, and vehicle make/model are required.');
                }

                const phone10 = normalizePhoneLast10(phone);
                let cust = (await db.tableAll('customers')).find((c) => normalizePhoneLast10(c.phone) === phone10);
                if (cust) {
                    customerId = Number(cust.id);
                    if (isVip && !cust.is_vip) await db.tableUpdate('customers', customerId, { is_vip: 1 });
                } else {
                    cust = await db.tableInsert('customers', { user_id: null, full_name: fullName, phone, email, is_vip: isVip, address: '' });
                    customerId = Number(cust.id);
                }

                let veh = (await db.tableAll('vehicles')).find((v) => normalizePlate(v.plate_number) === plate);
                if (veh) {
                    vehicleId = Number(veh.id);
                    if (odometer > 0) await db.tableUpdate('vehicles', vehicleId, { odometer_km: odometer });
                } else {
                    veh = await db.tableInsert('vehicles', {
                        customer_id: customerId,
                        plate_number: plate,
                        vehicle_type: vehicleType,
                        make_model: makeModel,
                        color,
                        odometer_km: odometer,
                    });
                    vehicleId = Number(veh.id);
                }
                if (priority === 'normal' && isVip) priority = 'vip';
            }

            const tokenData = await generateNextToken(db, service.category);
            const visit = await db.tableInsert('service_visits', {
                token_number: tokenData.token_number,
                token_date: tokenData.token_date,
                daily_seq: tokenData.daily_seq,
                queue_category: service.category,
                priority,
                customer_id: customerId,
                vehicle_id: vehicleId,
                service_id: serviceId,
                appointment_id: null,
                assigned_mechanic_id: null,
                reason_for_visit: reason || service.name,
                issues_reported: issues,
                status: 'pending',
                pickup_ready: 0,
                picked_up: 0,
                est_minutes: Number(service.est_minutes),
                mechanic_notes: '',
                tasks_json: createDefaultTasksForService(service.category, service.name),
                checked_in_at: toLocalDateTimeStr(),
                started_at: null,
                completed_at: null,
            });

            if (assignMode === 'auto') {
                await autoAssignMechanic(db, visit.id);
            } else if (/^\d+$/.test(assignMode) && Number(assignMode) > 0) {
                await db.tableUpdate('service_visits', visit.id, { assigned_mechanic_id: Number(assignMode) });
            }

            return { visit, customerId, plate, makeModel };
        });

        const stationName = await db.getSetting('station_name', constants.APP_SHORT_NAME);
        const msg = `${stationName}: Welcome! Your ${result.makeModel} (${result.plate}) is checked in under ${service.category} queue. Token: ${result.visit.token_number} (Priority: ${priority.toUpperCase()}).`;
        await dispatchCustomerNotifications(db, result.customerId, result.visit.id, `Check-In Token ${result.visit.token_number}`, msg);

        res.status(201).json({ ok: true, visit: result.visit });
    }));

    router.post('/admin/appointments/:id/checkin', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const apptId = Number(req.params.id);
        const ap = await db.tableGet('appointments', apptId);
        if (!ap || ap.status !== 'confirmed') {
            return res.status(404).json({ ok: false, error: 'Confirmed appointment not found.' });
        }

        const [srv, cust, veh] = await Promise.all([
            db.tableGet('service_catalog', ap.service_id),
            db.tableGet('customers', ap.customer_id),
            db.tableGet('vehicles', ap.vehicle_id),
        ]);

        const visit = await db.withTransaction(async () => {
            const tokenData = await generateNextToken(db, srv.category);
            const v = await db.tableInsert('service_visits', {
                token_number: tokenData.token_number,
                token_date: tokenData.token_date,
                daily_seq: tokenData.daily_seq,
                queue_category: srv.category,
                priority: cust && Number(cust.is_vip) ? 'vip' : 'normal',
                customer_id: Number(ap.customer_id),
                vehicle_id: Number(ap.vehicle_id),
                service_id: Number(ap.service_id),
                appointment_id: apptId,
                assigned_mechanic_id: null,
                reason_for_visit: `Online Appointment ${ap.booking_ref}`,
                issues_reported: ap.notes || '',
                status: 'pending',
                pickup_ready: 0,
                picked_up: 0,
                est_minutes: Number(srv.est_minutes),
                mechanic_notes: '',
                tasks_json: createDefaultTasksForService(srv.category, srv.name),
                checked_in_at: toLocalDateTimeStr(),
                started_at: null,
                completed_at: null,
            });
            await autoAssignMechanic(db, v.id);
            await db.tableUpdate('appointments', apptId, { status: 'checked_in' });
            return v;
        });

        const msg = `${await db.getSetting('station_name', constants.APP_SHORT_NAME)}: Appointment ${ap.booking_ref} checked in for ${veh.plate_number}. Token: ${visit.token_number}.`;
        await dispatchCustomerNotifications(db, ap.customer_id, visit.id, `Token ${visit.token_number} Issued`, msg);
        res.json({ ok: true, visit });
    }));

    router.post('/admin/staff/:id', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') {
            return res.status(403).json({ ok: false, error: 'Admin access required.' });
        }
        const staffId = Number(req.params.id);
        const target = await db.tableGet('users', staffId);
        if (!target || !['admin', 'mechanic'].includes(target.role)) {
            return res.status(404).json({ ok: false, error: 'Staff member not found.' });
        }
        const body = req.body || {};
        const patch = {};
        if (body.availability && ['available', 'busy', 'off-duty'].includes(body.availability)) patch.availability = body.availability;
        if (body.specialty && ['All', ...Object.keys(constants.QUEUE_CATEGORIES)].includes(body.specialty)) patch.specialty = body.specialty;
        if (body.is_active !== undefined && staffId !== Number(req.currentUser.id)) patch.is_active = body.is_active ? 1 : 0;

        const updated = await db.tableUpdate('users', staffId, patch);
        res.json({ ok: true, staff: sanitizeUser(updated) });
    }));

    // ---------- Mechanic Dashboard ----------
    router.get('/mechanic/dashboard', asyncHandler(async (req, res) => {
        if (!req.currentUser || !['mechanic', 'admin'].includes(req.currentUser.role)) {
            return res.status(403).json({ ok: false, error: 'Mechanic or Admin login required.' });
        }
        const today = toLocalDateStr();
        const [rawAssigned, inventory, rawQueries] = await Promise.all([
            db.all(
                "SELECT * FROM service_visits WHERE assigned_mechanic_id = ? AND status != 'cancelled' AND (status IN ('pending', 'in-progress') OR token_date = ?)",
                [Number(req.currentUser.id), today]
            ),
            db.all('SELECT * FROM inventory_parts ORDER BY part_name ASC'),
            getEnrichedQueries(db),
        ]);

        const myVisits = (await enrichVisits(db, rawAssigned)).sort((a, b) => {
            const stRank = (s) => (s === 'in-progress' ? 1 : s === 'pending' ? 2 : 3);
            const prRank = (p) => (p === 'emergency' ? 1 : p === 'vip' ? 2 : 3);
            return stRank(a.status) - stRank(b.status) || prRank(a.priority) - prRank(b.priority) || a.daily_seq - b.daily_seq;
        });

        const queries = rawQueries.map((q) => ({
            ...q,
            assigned_to_me: Number(q.assigned_mechanic_id) === Number(req.currentUser.id),
        }));

        res.json({
            ok: true,
            user: sanitizeUser(req.currentUser),
            job_cards: myVisits,
            inventory,
            queries,
        });
    }));

    router.post('/mechanic/availability', asyncHandler(async (req, res) => {
        if (!req.currentUser || !['mechanic', 'admin'].includes(req.currentUser.role)) {
            return res.status(403).json({ ok: false, error: 'Staff access required.' });
        }
        const availability = String(req.body?.availability || 'available');
        if (!['available', 'busy', 'off-duty'].includes(availability)) {
            return res.status(400).json({ ok: false, error: 'Invalid availability status.' });
        }
        const updated = await db.tableUpdate('users', req.currentUser.id, { availability });
        res.json({ ok: true, user: sanitizeUser(updated) });
    }));

    // ---------- Digital Job Card Operations ----------
    router.post('/visits/:id/assign', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const visitId = Number(req.params.id);
        const body = req.body || {};
        if (body.mode === 'auto') {
            const mech = await autoAssignMechanic(db, visitId);
            if (!mech) return res.status(404).json({ ok: false, error: 'No available mechanic found.' });
            return res.json({ ok: true, mechanic: sanitizeUser(mech) });
        }
        const mechId = Number(body.mechanic_id || 0);
        if (!mechId) return res.status(400).json({ ok: false, error: 'Choose a mechanic.' });
        await db.tableUpdate('service_visits', visitId, { assigned_mechanic_id: mechId });
        res.json({ ok: true });
    }));

    router.post('/visits/:id/priority', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const visitId = Number(req.params.id);
        const priority = String(req.body?.priority || 'normal');
        if (!Object.prototype.hasOwnProperty.call(constants.PRIORITY_LEVELS, priority)) {
            return res.status(400).json({ ok: false, error: 'Invalid priority level.' });
        }
        await db.tableUpdate('service_visits', visitId, { priority });
        res.json({ ok: true });
    }));

    router.post('/visits/:id/status', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit) return res.status(404).json({ ok: false, error: 'Job card not found.' });
        if (!canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied for this job card.' });

        const newStatus = String(req.body?.new_status || '');
        const veh = await db.tableGet('vehicles', visit.vehicle_id);
        const stationName = await db.getSetting('station_name', constants.APP_SHORT_NAME);

        if (newStatus === 'in-progress') {
            let mechId = visit.assigned_mechanic_id;
            if (!mechId) {
                if (req.currentUser.role === 'mechanic') {
                    mechId = req.currentUser.id;
                    await db.tableUpdate('service_visits', visitId, { assigned_mechanic_id: mechId });
                } else {
                    const assigned = await autoAssignMechanic(db, visitId);
                    mechId = assigned ? assigned.id : null;
                }
            }
            const mech = mechId ? await db.tableGet('users', mechId) : null;
            await db.tableUpdate('service_visits', visitId, {
                status: 'in-progress',
                started_at: visit.started_at || toLocalDateTimeStr(),
            });
            const mechLabel = mech ? ` by ${mech.full_name}` : '';
            const msg = `${stationName}: Your ${veh.make_model} (${veh.plate_number}) Token ${visit.token_number} is now IN SERVICE${mechLabel}.`;
            await dispatchCustomerNotifications(db, visit.customer_id, visitId, `Service Started - Token ${visit.token_number}`, msg);
            return res.json({ ok: true, message: `Token ${visit.token_number} is now IN PROGRESS.` });
        }

        if (newStatus === 'completed') {
            await db.tableUpdate('service_visits', visitId, {
                status: 'completed',
                pickup_ready: 1,
                completed_at: visit.completed_at || toLocalDateTimeStr(),
            });
            const inv = await generateOrRefreshInvoice(db, visitId);
            const msg = `${stationName}: Your ${veh.make_model} (${veh.plate_number}) Token ${visit.token_number} is COMPLETED and READY FOR PICKUP! Invoice ${inv.invoice_number} Total: ${formatInr(inv.total_amount)}.`;
            await dispatchCustomerNotifications(db, visit.customer_id, visitId, `Ready for Pickup - Token ${visit.token_number}`, msg);
            return res.json({ ok: true, invoice: inv, message: `Token ${visit.token_number} completed & Ready for Pickup.` });
        }

        if (newStatus === 'picked_up') {
            await db.tableUpdate('service_visits', visitId, { status: 'completed', pickup_ready: 1, picked_up: 1 });
            return res.json({ ok: true, message: `Token ${visit.token_number} marked as Delivered.` });
        }

        if (newStatus === 'cancelled' && req.currentUser.role === 'admin') {
            const lines = await db.all('SELECT id FROM job_card_parts WHERE visit_id = ?', [visitId]);
            for (const l of lines) await removePartFromJobCard(db, visitId, l.id);
            await db.tableUpdate('service_visits', visitId, { status: 'cancelled' });
            return res.json({ ok: true, message: `Token ${visit.token_number} cancelled and parts restored.` });
        }

        res.status(400).json({ ok: false, error: 'Unsupported status transition.' });
    }));

    router.post('/visits/:id/tasks/toggle', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || !canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied.' });
        const idx = Number(req.body?.task_index);
        const tasks = JSON.parse(visit.tasks_json || '[]');
        if (tasks[idx]) {
            tasks[idx].done = !tasks[idx].done;
            await db.tableUpdate('service_visits', visitId, { tasks_json: JSON.stringify(tasks) });
        }
        res.json({ ok: true, tasks });
    }));

    router.post('/visits/:id/tasks/add', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || !canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied.' });
        const title = String(req.body?.title || '').trim();
        if (!title) return res.status(400).json({ ok: false, error: 'Task title is required.' });
        const tasks = JSON.parse(visit.tasks_json || '[]');
        tasks.push({ title, done: false });
        await db.tableUpdate('service_visits', visitId, { tasks_json: JSON.stringify(tasks) });
        res.json({ ok: true, tasks });
    }));

    router.post('/visits/:id/notes', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || !canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied.' });
        const estMinutes = Math.max(5, Number(req.body?.est_minutes || visit.est_minutes));
        const notes = String(req.body?.mechanic_notes ?? visit.mechanic_notes ?? '').trim();
        await db.tableUpdate('service_visits', visitId, { est_minutes: estMinutes, mechanic_notes: notes });
        res.json({ ok: true });
    }));

    router.post('/visits/:id/parts', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || !canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied.' });
        const resPart = await addPartToJobCard(db, visitId, Number(req.body?.part_id), Number(req.body?.qty || 1));
        res.status(resPart.ok ? 200 : 400).json(resPart);
    }));

    router.delete('/visits/:id/parts/:lineId', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Authentication required.' });
        const visitId = Number(req.params.id);
        const lineId = Number(req.params.lineId);
        const visit = await db.tableGet('service_visits', visitId);
        if (!visit || !canEditVisit(req.currentUser, visit)) return res.status(403).json({ ok: false, error: 'Permission denied.' });
        const resPart = await removePartFromJobCard(db, visitId, lineId);
        res.status(resPart.ok ? 200 : 400).json(resPart);
    }));

    // ---------- Inventory, Catalog, Billing & Settings ----------
    router.post('/inventory', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const body = req.body || {};
        const sku = String(body.sku || '').trim().toUpperCase();
        const partName = String(body.part_name || '').trim();
        if (!sku || !partName) return res.status(400).json({ ok: false, error: 'SKU and Part Name are required.' });
        if ((await db.tableAll('inventory_parts')).some((p) => p.sku.toUpperCase() === sku)) {
            return res.status(409).json({ ok: false, error: 'SKU already exists in inventory.' });
        }
        const part = await db.tableInsert('inventory_parts', {
            sku,
            part_name: partName,
            category: String(body.category || 'General').trim(),
            unit_price: Math.max(0, Number(body.unit_price || 0)),
            stock_qty: Math.max(0, parseInt(body.stock_qty || 0, 10)),
            min_threshold: Math.max(1, parseInt(body.min_threshold || 5, 10)),
            unit_label: String(body.unit_label || 'pcs').trim() || 'pcs',
            updated_at: toLocalDateTimeStr(),
        });
        res.status(201).json({ ok: true, part });
    }));

    router.post('/inventory/:id/restock', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const partId = Number(req.params.id);
        const part = await db.tableGet('inventory_parts', partId);
        if (!part) return res.status(404).json({ ok: false, error: 'Part not found.' });
        const body = req.body || {};
        const addQty = parseInt(body.add_qty || 0, 10);
        const unitPrice = body.unit_price !== undefined && body.unit_price !== '' ? Math.max(0, Number(body.unit_price)) : Number(part.unit_price);
        const updated = await db.tableUpdate('inventory_parts', partId, {
            stock_qty: Math.max(0, Number(part.stock_qty) + addQty),
            unit_price: unitPrice,
            updated_at: toLocalDateTimeStr(),
        });
        res.json({ ok: true, part: updated });
    }));

    router.post('/catalog', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const body = req.body || {};
        const name = String(body.name || '').trim();
        const category = String(body.category || 'Servicing');
        if (!name || !constants.QUEUE_CATEGORIES[category]) {
            return res.status(400).json({ ok: false, error: 'Valid service name and category are required.' });
        }
        const srv = await db.tableInsert('service_catalog', {
            name,
            category,
            description: String(body.description || '').trim(),
            vehicle_type: String(body.vehicle_type || 'All').trim(),
            base_price: Math.max(0, Number(body.base_price || 0)),
            est_minutes: Math.max(5, parseInt(body.est_minutes || 30, 10)),
            is_active: 1,
        });
        res.status(201).json({ ok: true, service: srv });
    }));

    router.post('/catalog/:id/toggle', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const srv = await db.tableGet('service_catalog', Number(req.params.id));
        if (!srv) return res.status(404).json({ ok: false, error: 'Service not found.' });
        const updated = await db.tableUpdate('service_catalog', srv.id, { is_active: Number(srv.is_active) === 1 ? 0 : 1 });
        res.json({ ok: true, service: updated });
    }));

    router.get('/invoices/:id', asyncHandler(async (req, res) => {
        if (!req.currentUser) return res.status(401).json({ ok: false, error: 'Please sign in to view invoices.' });
        const inv = await db.tableGet('invoices', Number(req.params.id));
        if (!inv) return res.status(404).json({ ok: false, error: 'Invoice not found.' });

        if (req.currentUser.role === 'user') {
            const cust = await ensureCustomerForUser(req.currentUser);
            if (Number(inv.customer_id) !== Number(cust.id)) {
                return res.status(403).json({ ok: false, error: 'Access denied to this invoice.' });
            }
        }

        const visit = await db.tableGet('service_visits', inv.visit_id);
        const [veh, cust, srv, mech, parts, settings] = await Promise.all([
            db.tableGet('vehicles', visit.vehicle_id),
            db.tableGet('customers', inv.customer_id),
            db.tableGet('service_catalog', visit.service_id),
            visit.assigned_mechanic_id ? db.tableGet('users', visit.assigned_mechanic_id) : null,
            db.all('SELECT * FROM job_card_parts WHERE visit_id = ?', [Number(visit.id)]),
            db.getAllSettings(),
        ]);

        res.json({
            ok: true,
            invoice: inv,
            visit,
            vehicle: veh,
            customer: cust,
            service: srv,
            mechanic_name: mech ? mech.full_name : 'Station Team',
            parts,
            settings,
        });
    }));

    router.post('/invoices/generate', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const visitId = Number(req.body?.visit_id || 0);
        if (!visitId) return res.status(400).json({ ok: false, error: 'Visit ID required.' });
        const labor = req.body?.labor_amount !== undefined && req.body?.labor_amount !== '' ? Number(req.body.labor_amount) : null;
        const discount = req.body?.discount_amount !== undefined && req.body?.discount_amount !== '' ? Number(req.body.discount_amount) : 0;
        const inv = await generateOrRefreshInvoice(db, visitId, labor, discount);
        res.json({ ok: true, invoice: inv });
    }));

    router.post('/invoices/:id/payment', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const inv = await db.tableGet('invoices', Number(req.params.id));
        if (!inv) return res.status(404).json({ ok: false, error: 'Invoice not found.' });
        const body = req.body || {};
        const payAmt = Math.max(0, Number(body.paid_amount || 0));
        const methodName = ['UPI', 'Cash', 'Card'].includes(body.payment_method) ? body.payment_method : 'UPI';
        const payRef = String(body.payment_ref || '').trim();

        const total = Number(inv.total_amount);
        const clamped = Math.min(total, Math.round(payAmt * 100) / 100);
        let paymentStatus = 'unpaid';
        let paidAt = inv.paid_at;
        if (clamped >= total && total > 0) {
            paymentStatus = 'paid';
            paidAt = toLocalDateTimeStr();
        } else if (clamped > 0) {
            paymentStatus = 'partial';
        }

        const updated = await db.tableUpdate('invoices', inv.id, {
            paid_amount: clamped,
            payment_status: paymentStatus,
            payment_method: methodName,
            payment_ref: payRef,
            paid_at: paidAt,
        });

        if (paymentStatus === 'paid') {
            const msg = `${await db.getSetting('station_name', constants.APP_SHORT_NAME)}: Payment of ${formatInr(clamped)} received via ${methodName} for Invoice ${inv.invoice_number}. Thank you!`;
            await dispatchCustomerNotifications(db, inv.customer_id, inv.visit_id, `Payment Receipt - ${inv.invoice_number}`, msg);
        }
        res.json({ ok: true, invoice: updated });
    }));

    router.post('/settings', asyncHandler(async (req, res) => {
        if (!req.currentUser || req.currentUser.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin access required.' });
        const body = req.body || {};
        const pairs = {};
        for (const k of Object.keys(constants.DEFAULT_SETTINGS)) {
            if (Object.prototype.hasOwnProperty.call(body, k)) {
                pairs[k] = String(body[k] ?? '').trim();
            }
        }
        await db.saveSettings(pairs);
        res.json({ ok: true, settings: await db.getAllSettings() });
    }));

    return router;
}

module.exports = { createApiRouter, redirectForRole };
