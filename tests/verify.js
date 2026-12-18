/**
 * End-to-End Express + sqlite3 Verification Suite
 * Run via: npm test  (or node tests/verify.js)
 */

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDatabase } = require('../database/db');
const { createApp } = require('../server');

async function reqJson(baseUrl, method, pathUrl, { body, cookie } = {}) {
    const res = await fetch(baseUrl + pathUrl, {
        method,
        headers: {
            Accept: 'application/json',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    const parsedCookie = setCookie ? setCookie.split(';')[0] : cookie;
    const data = await res.json();
    return { status: res.status, data, cookie: parsedCookie };
}

async function runTests() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'autopulse-express-'));
    const sqlitePath = path.join(tmpDir, 'database.sqlite');
    const db = await createDatabase({ sqlitePath });
    const app = createApp(db);
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
        console.log(`Running tests using Express + ${db.driver} (${sqlitePath})`);

        // 0. Website Auth Gate (logged-out visitors redirected to /login.html; APIs return 401)
        for (const guardedPath of ['/', '/index.html', '/portal.html', '/admin.html', '/mechanic.html']) {
            const r = await fetch(baseUrl + guardedPath, { redirect: 'manual' });
            assert.equal(r.status, 302, `${guardedPath} should redirect when unauthenticated`);
            assert.equal(r.headers.get('location'), '/login.html');
        }

        const loginPageRes = await fetch(baseUrl + '/login.html');
        assert.equal(loginPageRes.status, 200);
        const registerPageRes = await fetch(baseUrl + '/register.html');
        assert.equal(registerPageRes.status, 200);

        const unauthQueue = await reqJson(baseUrl, 'GET', '/api/queue');
        assert.equal(unauthQueue.status, 401);
        const unauthSlots = await reqJson(baseUrl, 'GET', '/api/slots');
        assert.equal(unauthSlots.status, 401);

        // 1. Mobile-Number Registration for User & Mechanic (Admin self-registration blocked)
        const rejectAdminReg = await reqJson(baseUrl, 'POST', '/api/auth/register', {
            body: {
                role: 'admin',
                full_name: 'Blocked Admin',
                phone: '9870005566',
                password: 'password123',
            },
        });
        assert.equal(rejectAdminReg.status, 403);

        const regUser = await reqJson(baseUrl, 'POST', '/api/auth/register', {
            body: {
                role: 'user',
                full_name: 'Test Customer',
                phone: '9870001122',
                email: 'testcust@example.com',
                password: 'password123',
                plate_number: 'MH12TT9900',
                vehicle_type: 'Hatchback / Sedan',
                make_model: 'Maruti Swift',
            },
        });
        assert.equal(regUser.status, 201);
        assert.equal(regUser.data.user.role, 'user');
        assert.equal(regUser.data.user.username, '9870001122');

        const regMech = await reqJson(baseUrl, 'POST', '/api/auth/register', {
            body: {
                role: 'mechanic',
                full_name: 'Test Mechanic',
                phone: '9870003344',
                specialty: 'Repairs',
                password: 'password123',
            },
        });
        assert.equal(regMech.status, 201);
        assert.equal(regMech.data.user.role, 'mechanic');
        assert.equal(regMech.data.user.username, '9870003344');

        // 2. Unified Single Login (Admin: admin/admin123, Customer & Mechanic via mobile no. + password)
        const loginAdmin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
            body: { identifier: 'admin', password: 'admin123' },
        });
        assert.equal(loginAdmin.status, 200);
        assert.equal(loginAdmin.data.user.role, 'admin');
        const adminCookie = loginAdmin.cookie;

        const loginUser = await reqJson(baseUrl, 'POST', '/api/auth/login', {
            body: { identifier: '9870001122', password: 'password123' },
        });
        assert.equal(loginUser.status, 200);
        assert.equal(loginUser.data.user.role, 'user');
        const userCookie = loginUser.cookie;

        const loginMech = await reqJson(baseUrl, 'POST', '/api/auth/login', {
            body: { identifier: '9870003344', password: 'password123' },
        });
        assert.equal(loginMech.status, 200);
        assert.equal(loginMech.data.user.role, 'mechanic');
        const mechCookie = loginMech.cookie;

        // Authenticated access to home HTML, /api/queue, and role page guards
        const homeRes = await fetch(baseUrl + '/', { headers: { Cookie: userCookie } });
        assert.equal(homeRes.status, 200);
        const homeHtml = await homeRes.text();
        assert.ok(homeHtml.includes('Digital Vehicle Service Station'));

        const userBlockedAdmin = await fetch(baseUrl + '/admin.html', {
            headers: { Cookie: userCookie },
            redirect: 'manual',
        });
        assert.equal(userBlockedAdmin.status, 302);
        assert.equal(userBlockedAdmin.headers.get('location'), '/index.html');

        const authQueue = await reqJson(baseUrl, 'GET', '/api/queue', { cookie: userCookie });
        assert.equal(authQueue.status, 200);
        assert.equal(authQueue.data.ok, true);
        assert.ok(authQueue.data.catalog.length >= 10);

        // 3. Explicit CRUD on `users` table (/api/users)
        const listUsers = await reqJson(baseUrl, 'GET', '/api/users', { cookie: adminCookie });
        assert.equal(listUsers.status, 200);
        assert.ok(listUsers.data.users.length >= 9);

        const createdCrudUser = await reqJson(baseUrl, 'POST', '/api/users', {
            cookie: adminCookie,
            body: {
                username: 'crud_user',
                full_name: 'CRUD Test User',
                role: 'user',
                phone: '9911223344',
                password: 'password123',
            },
        });
        assert.equal(createdCrudUser.status, 201);
        const crudId = createdCrudUser.data.user.id;

        const readCrudUser = await reqJson(baseUrl, 'GET', `/api/users/${crudId}`, { cookie: adminCookie });
        assert.equal(readCrudUser.status, 200);
        assert.equal(readCrudUser.data.user.username, 'crud_user');

        const updatedCrudUser = await reqJson(baseUrl, 'PUT', `/api/users/${crudId}`, {
            cookie: adminCookie,
            body: { full_name: 'CRUD Updated Name', availability: 'busy' },
        });
        assert.equal(updatedCrudUser.status, 200);
        assert.equal(updatedCrudUser.data.user.full_name, 'CRUD Updated Name');

        const deletedCrudUser = await reqJson(baseUrl, 'DELETE', `/api/users/${crudId}`, { cookie: adminCookie });
        assert.equal(deletedCrudUser.status, 200);

        // 4. Logged-in User sends a Query -> Visible on BOTH Admin Dashboard & Mechanic Dashboard
        const sendQuery = await reqJson(baseUrl, 'POST', '/api/queries', {
            cookie: userCookie,
            body: {
                category: 'Repair Issue',
                subject: 'Clutch pedal feels stiff',
                message: 'Can a mechanic inspect the clutch cable during service?',
            },
        });
        assert.equal(sendQuery.status, 201);
        const queryId = sendQuery.data.query.id;

        const adminDash = await reqJson(baseUrl, 'GET', '/api/admin/dashboard', { cookie: adminCookie });
        assert.equal(adminDash.status, 200);
        assert.ok(adminDash.data.queries.some((q) => q.id === queryId && q.subject === 'Clutch pedal feels stiff'));

        const mechDash = await reqJson(baseUrl, 'GET', '/api/mechanic/dashboard', { cookie: mechCookie });
        assert.equal(mechDash.status, 200);
        assert.ok(mechDash.data.queries.some((q) => q.id === queryId && q.subject === 'Clutch pedal feels stiff'));

        const mechReply = await reqJson(baseUrl, 'POST', `/api/queries/${queryId}/reply`, {
            cookie: mechCookie,
            body: { reply_text: 'Sure, we will inspect and lubricate the clutch cable.', status: 'in-review' },
        });
        assert.equal(mechReply.status, 200);

        const custDash = await reqJson(baseUrl, 'GET', '/api/customer/dashboard', { cookie: userCookie });
        assert.equal(custDash.status, 200);
        const matchedQuery = custDash.data.queries.find((q) => q.id === queryId);
        assert.equal(matchedQuery.replied_by_role, 'mechanic');
        assert.equal(matchedQuery.status, 'in-review');

        // 5. Check-In + Part Deduction + Complete + 18% GST Invoice + UPI Payment
        const custVehicleId = custDash.data.vehicles[0].id;
        const checkin = await reqJson(baseUrl, 'POST', '/api/admin/checkin', {
            cookie: adminCookie,
            body: {
                existing_vehicle_id: custVehicleId,
                service_id: 7,
                priority: 'emergency',
                mechanic_assign: 'auto',
                reason_for_visit: 'Brake inspection',
            },
        });
        assert.equal(checkin.status, 201);
        const visitId = checkin.data.visit.id;

        const addPart = await reqJson(baseUrl, 'POST', `/api/visits/${visitId}/parts`, {
            cookie: adminCookie,
            body: { part_id: 3, qty: 2 },
        });
        assert.equal(addPart.status, 200);

        const complete = await reqJson(baseUrl, 'POST', `/api/visits/${visitId}/status`, {
            cookie: adminCookie,
            body: { new_status: 'completed' },
        });
        assert.equal(complete.status, 200);
        assert.ok(complete.data.invoice.invoice_number.startsWith('INV-'));

        const pay = await reqJson(baseUrl, 'POST', `/api/invoices/${complete.data.invoice.id}/payment`, {
            cookie: adminCookie,
            body: {
                paid_amount: complete.data.invoice.total_amount,
                payment_method: 'UPI',
                payment_ref: 'UPI-TEST-99',
            },
        });
        assert.equal(pay.status, 200);
        assert.equal(pay.data.invoice.payment_status, 'paid');

        console.log('ALL EXPRESS + SQLITE3 END-TO-END TESTS PASSED!');
    } finally {
        await new Promise((resolve) => server.close(resolve));
        await db.close();
        try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
            // ignore Windows temp lock
        }
    }
}

runTests().catch((err) => {
    console.error('TEST FAILED:', err);
    process.exit(1);
});
