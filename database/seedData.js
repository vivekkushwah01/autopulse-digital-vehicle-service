/**
 * Realistic INR Demo Seed Builder (dynamically anchored to today's local date)
 */

'use strict';

const { hashPassword } = require('../src/security');
const { toLocalDateStr, toLocalDateTimeStr, shiftDateTime } = require('../src/helpers');

function buildSeedRecords() {
    const now = new Date();
    const today = toLocalDateStr(now);
    const weekAgoDate = toLocalDateStr(shiftDateTime(now, { days: -7 }));
    const tomorrowDate = toLocalDateStr(shiftDateTime(now, { days: 1 }));
    const nowStr = toLocalDateTimeStr(now);

    const adminHash = hashPassword('admin123');
    const mechHash = hashPassword('mech123');
    const userHash = hashPassword('user123');

    return {
        users: [
            { id: 1, username: 'admin', password_hash: adminHash, full_name: 'Vikram Deshmukh (Advisor)', role: 'admin', phone: '+919820011223', email: 'admin@autopulsestation.in', specialty: 'All', availability: 'available', is_active: 1, created_at: nowStr },
            { id: 2, username: 'mech1', password_hash: mechHash, full_name: 'Rajesh Kumar', role: 'mechanic', phone: '+919820022331', email: 'rajesh@autopulsestation.in', specialty: 'Servicing', availability: 'busy', is_active: 1, created_at: nowStr },
            { id: 3, username: 'mech2', password_hash: mechHash, full_name: 'Arjun Nair', role: 'mechanic', phone: '+919820022332', email: 'arjun@autopulsestation.in', specialty: 'Repairs', availability: 'busy', is_active: 1, created_at: nowStr },
            { id: 4, username: 'mech3', password_hash: mechHash, full_name: 'Imran Shaikh', role: 'mechanic', phone: '+919820022333', email: 'imran@autopulsestation.in', specialty: 'Washing', availability: 'available', is_active: 1, created_at: nowStr },
            { id: 5, username: 'mech4', password_hash: mechHash, full_name: 'Suresh Patil', role: 'mechanic', phone: '+919820022334', email: 'suresh@autopulsestation.in', specialty: 'Diagnostics', availability: 'available', is_active: 1, created_at: nowStr },
            { id: 6, username: 'aarav', password_hash: userHash, full_name: 'Aarav Kulkarni', role: 'user', phone: '9876543210', email: 'aarav.k@example.com', specialty: 'All', availability: 'available', is_active: 1, created_at: nowStr },
            { id: 7, username: 'meera', password_hash: userHash, full_name: 'Meera Iyer', role: 'user', phone: '9833445566', email: 'meera.iyer@example.com', specialty: 'All', availability: 'available', is_active: 1, created_at: nowStr },
        ],

        customers: [
            { id: 1, user_id: 6, full_name: 'Aarav Kulkarni', phone: '9876543210', email: 'aarav.k@example.com', is_vip: 1, address: 'Kothrud, Pune', created_at: nowStr },
            { id: 2, user_id: null, full_name: 'Priya Sharma', phone: '9811122233', email: 'priya.sharma@example.com', is_vip: 0, address: 'Baner, Pune', created_at: nowStr },
            { id: 3, user_id: null, full_name: 'Rohan Verma', phone: '9822334455', email: 'rohan.verma@example.com', is_vip: 0, address: 'Viman Nagar, Pune', created_at: nowStr },
            { id: 4, user_id: 7, full_name: 'Meera Iyer', phone: '9833445566', email: 'meera.iyer@example.com', is_vip: 1, address: 'Aundh, Pune', created_at: nowStr },
            { id: 5, user_id: null, full_name: 'Kabir Malhotra', phone: '9844556677', email: 'kabir.m@example.com', is_vip: 0, address: 'Hinjewadi, Pune', created_at: nowStr },
        ],

        vehicles: [
            { id: 1, customer_id: 1, plate_number: 'MH12AB1234', vehicle_type: 'Hatchback / Sedan', make_model: 'Hyundai i20 Asta', model_year: 2022, color: 'Phantom Black', odometer_km: 24800, created_at: nowStr },
            { id: 2, customer_id: 2, plate_number: 'MH12CD5678', vehicle_type: 'SUV / MPV', make_model: 'Tata Safari XZ+', model_year: 2023, color: 'Orcus White', odometer_km: 18450, created_at: nowStr },
            { id: 3, customer_id: 3, plate_number: 'MH14EF9012', vehicle_type: 'Two-Wheeler', make_model: 'Royal Enfield Classic 350', model_year: 2021, color: 'Signals Marsh Grey', odometer_km: 14200, created_at: nowStr },
            { id: 4, customer_id: 4, plate_number: 'MH12GH3456', vehicle_type: 'Hatchback / Sedan', make_model: 'Honda City ZX', model_year: 2023, color: 'Radiant Red', odometer_km: 11300, created_at: nowStr },
            { id: 5, customer_id: 5, plate_number: 'MH12JK7890', vehicle_type: 'SUV / MPV', make_model: 'Mahindra XUV700', model_year: 2024, color: 'Midnight Black', odometer_km: 9600, created_at: nowStr },
        ],

        service_catalog: [
            { id: 1, name: 'Foam Wash & Interior Vacuum', category: 'Washing', description: 'High-pressure exterior foam wash, wheel arch rinse, and cabin vacuuming', vehicle_type: 'Hatchback / Sedan', base_price: 499, est_minutes: 25, is_active: 1, created_at: nowStr },
            { id: 2, name: 'SUV Full Spa & Underbody Wash', category: 'Washing', description: 'Complete exterior snow foam, underbody pressure wash, and dashboard polish', vehicle_type: 'SUV / MPV', base_price: 799, est_minutes: 40, is_active: 1, created_at: nowStr },
            { id: 3, name: 'Two-Wheeler Express Wash', category: 'Washing', description: 'Quick foam wash, chain clean, and wipe-down for bikes and scooters', vehicle_type: 'Two-Wheeler', base_price: 199, est_minutes: 15, is_active: 1, created_at: nowStr },
            { id: 4, name: 'Standard Periodic Service & Oil Change', category: 'Servicing', description: 'Synthetic engine oil top-up/change, oil & air filter check, 24-point safety inspection', vehicle_type: 'Hatchback / Sedan', base_price: 2499, est_minutes: 60, is_active: 1, created_at: nowStr },
            { id: 5, name: 'Two-Wheeler General Service', category: 'Servicing', description: 'Engine oil change, spark plug cleaning, brake adjustment, and chain lubrication', vehicle_type: 'Two-Wheeler', base_price: 749, est_minutes: 35, is_active: 1, created_at: nowStr },
            { id: 6, name: 'SUV Comprehensive 40-Point Service', category: 'Servicing', description: 'Full fluid inspection, filter service, wheel rotation, and suspension check', vehicle_type: 'SUV / MPV', base_price: 3999, est_minutes: 90, is_active: 1, created_at: nowStr },
            { id: 7, name: 'Brake Pad & Rotor Service', category: 'Repairs', description: 'Brake caliper cleaning, front/rear pad inspection and replacement', vehicle_type: 'All', base_price: 1499, est_minutes: 50, is_active: 1, created_at: nowStr },
            { id: 8, name: 'Clutch & Transmission Repair', category: 'Repairs', description: 'Clutch plate inspection, cable/hydraulic bleed, and gearbox tuning', vehicle_type: 'All', base_price: 2999, est_minutes: 110, is_active: 1, created_at: nowStr },
            { id: 9, name: 'AC Gas Refill & Cooling Repair', category: 'Repairs', description: 'AC pressure leak check, condenser clean, and refrigerant recharge', vehicle_type: 'Hatchback / Sedan', base_price: 1899, est_minutes: 45, is_active: 1, created_at: nowStr },
            { id: 10, name: 'OBD-II Engine & ECU Diagnostics', category: 'Diagnostics', description: 'Computerized fault code scan, sensor telemetry check, and error reset', vehicle_type: 'All', base_price: 899, est_minutes: 30, is_active: 1, created_at: nowStr },
            { id: 11, name: 'Battery & Alternator Health Check', category: 'Diagnostics', description: 'Load test, charging voltage check, and terminal cleaning', vehicle_type: 'All', base_price: 399, est_minutes: 20, is_active: 1, created_at: nowStr },
        ],

        inventory_parts: [
            { id: 1, sku: 'OIL-5W30-4L', part_name: 'Synthetic Engine Oil 5W-30 (4L)', category: 'Lubricants', unit_price: 1650, stock_qty: 18, min_threshold: 6, unit_label: 'can', updated_at: nowStr },
            { id: 2, sku: 'OIL-10W30-1L', part_name: 'Two-Wheeler Engine Oil 10W-30 (1L)', category: 'Lubricants', unit_price: 420, stock_qty: 24, min_threshold: 8, unit_label: 'bottle', updated_at: nowStr },
            { id: 3, sku: 'FLT-OIL-01', part_name: 'Spin-On Oil Filter', category: 'Filters', unit_price: 320, stock_qty: 14, min_threshold: 5, unit_label: 'pcs', updated_at: nowStr },
            { id: 4, sku: 'FLT-AIR-02', part_name: 'Cabin & Engine Air Filter', category: 'Filters', unit_price: 580, stock_qty: 4, min_threshold: 5, unit_label: 'pcs', updated_at: nowStr },
            { id: 5, sku: 'BRK-PAD-FR', part_name: 'Ceramic Front Brake Pad Set', category: 'Brakes', unit_price: 1450, stock_qty: 3, min_threshold: 5, unit_label: 'set', updated_at: nowStr },
            { id: 6, sku: 'SPK-NGK-01', part_name: 'Iridium Spark Plug', category: 'Ignition', unit_price: 390, stock_qty: 20, min_threshold: 6, unit_label: 'pcs', updated_at: nowStr },
            { id: 7, sku: 'WIP-BLD-22', part_name: 'All-Weather Wiper Blade Pair', category: 'Accessories', unit_price: 650, stock_qty: 11, min_threshold: 4, unit_label: 'pair', updated_at: nowStr },
            { id: 8, sku: 'CLN-WASH-500', part_name: 'pH-Neutral Snow Foam Shampoo', category: 'Detailing', unit_price: 280, stock_qty: 15, min_threshold: 4, unit_label: 'bottle', updated_at: nowStr },
            { id: 9, sku: 'BAT-12V-45AH', part_name: '12V 45Ah Maintenance-Free Battery', category: 'Electrical', unit_price: 4600, stock_qty: 5, min_threshold: 2, unit_label: 'unit', updated_at: nowStr },
            { id: 10, sku: 'AC-R134A-CAN', part_name: 'AC Refrigerant Gas R134a Refill', category: 'AC & Cooling', unit_price: 950, stock_qty: 7, min_threshold: 3, unit_label: 'can', updated_at: nowStr },
        ],

        service_visits: [
            {
                id: 1, token_number: 'S-001', token_date: weekAgoDate, daily_seq: 1, queue_category: 'Servicing', priority: 'vip',
                customer_id: 1, vehicle_id: 1, service_id: 4, appointment_id: null, assigned_mechanic_id: 2,
                reason_for_visit: '10,000 km scheduled periodic maintenance',
                issues_reported: 'Slight engine vibration at idle and wiper streak',
                status: 'completed', pickup_ready: 1, picked_up: 1, est_minutes: 60,
                mechanic_notes: 'Replaced synthetic oil, oil filter, and wiper blades. Test drive smooth.',
                tasks_json: JSON.stringify([
                    { title: 'Drain old engine oil & replace filter', done: true },
                    { title: 'Inspect brake fluid & coolant levels', done: true },
                    { title: 'Replace front wiper blades', done: true },
                    { title: 'Road test & final QA', done: true },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 1 })),
                started_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 1, minutes: 10 })),
                completed_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 2 })),
            },
            {
                id: 2, token_number: 'S-001', token_date: today, daily_seq: 1, queue_category: 'Servicing', priority: 'vip',
                customer_id: 1, vehicle_id: 1, service_id: 4, appointment_id: null, assigned_mechanic_id: 2,
                reason_for_visit: 'Pre-monsoon periodic check & oil top-up',
                issues_reported: 'AC cooling feels weak in afternoon traffic',
                status: 'in-progress', pickup_ready: 0, picked_up: 0, est_minutes: 60,
                mechanic_notes: 'Oil change underway; checking AC condenser fins.',
                tasks_json: JSON.stringify([
                    { title: '24-point safety inspection', done: true },
                    { title: 'Synthetic engine oil & filter check', done: false },
                    { title: 'AC vent temperature check', done: false },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -40 })),
                started_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -25 })),
                completed_at: null,
            },
            {
                id: 3, token_number: 'S-002', token_date: today, daily_seq: 2, queue_category: 'Servicing', priority: 'normal',
                customer_id: 3, vehicle_id: 3, service_id: 5, appointment_id: null, assigned_mechanic_id: null,
                reason_for_visit: 'Two-wheeler regular service',
                issues_reported: 'Chain slack noise while shifting',
                status: 'pending', pickup_ready: 0, picked_up: 0, est_minutes: 35, mechanic_notes: '',
                tasks_json: JSON.stringify([
                    { title: 'Engine oil drain & refill', done: false },
                    { title: 'Chain clean, tension & lube', done: false },
                    { title: 'Brake shoe adjustment', done: false },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -18 })),
                started_at: null,
                completed_at: null,
            },
            {
                id: 4, token_number: 'R-001', token_date: today, daily_seq: 1, queue_category: 'Repairs', priority: 'emergency',
                customer_id: 2, vehicle_id: 2, service_id: 7, appointment_id: null, assigned_mechanic_id: 3,
                reason_for_visit: 'Urgent brake squeal and soft pedal',
                issues_reported: 'Front brake grinding sound on sudden braking',
                status: 'in-progress', pickup_ready: 0, picked_up: 0, est_minutes: 50,
                mechanic_notes: 'Front brake pads worn down to 1mm; replacing pad set now.',
                tasks_json: JSON.stringify([
                    { title: 'Remove wheels & inspect discs', done: true },
                    { title: 'Replace front brake pad set', done: false },
                    { title: 'Bleed brake lines & test', done: false },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -30 })),
                started_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -15 })),
                completed_at: null,
            },
            {
                id: 5, token_number: 'W-001', token_date: today, daily_seq: 1, queue_category: 'Washing', priority: 'vip',
                customer_id: 4, vehicle_id: 4, service_id: 1, appointment_id: null, assigned_mechanic_id: 4,
                reason_for_visit: 'Express exterior foam wash & interior vacuum',
                issues_reported: 'Tree sap marks on roof',
                status: 'completed', pickup_ready: 1, picked_up: 0, est_minutes: 25,
                mechanic_notes: 'Sap removed safely, foam wash and interior vacuum finished.',
                tasks_json: JSON.stringify([
                    { title: 'Pre-rinse & sap spot treatment', done: true },
                    { title: 'Snow foam wash & microfiber dry', done: true },
                    { title: 'Interior vacuum & mat wash', done: true },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -55 })),
                started_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -45 })),
                completed_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -12 })),
            },
            {
                id: 6, token_number: 'W-002', token_date: today, daily_seq: 2, queue_category: 'Washing', priority: 'normal',
                customer_id: 5, vehicle_id: 5, service_id: 2, appointment_id: null, assigned_mechanic_id: null,
                reason_for_visit: 'Highway mud & underbody spa',
                issues_reported: 'Heavy mud under wheel arches',
                status: 'pending', pickup_ready: 0, picked_up: 0, est_minutes: 40, mechanic_notes: '',
                tasks_json: JSON.stringify([
                    { title: 'High-pressure underbody wash', done: false },
                    { title: 'Snow foam body wash', done: false },
                    { title: 'Dashboard & tyre dressing', done: false },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -10 })),
                started_at: null,
                completed_at: null,
            },
            {
                id: 7, token_number: 'D-001', token_date: today, daily_seq: 1, queue_category: 'Diagnostics', priority: 'normal',
                customer_id: 2, vehicle_id: 2, service_id: 10, appointment_id: null, assigned_mechanic_id: 5,
                reason_for_visit: 'Check engine warning light',
                issues_reported: 'MIL indicator blinked twice yesterday morning',
                status: 'pending', pickup_ready: 0, picked_up: 0, est_minutes: 30, mechanic_notes: '',
                tasks_json: JSON.stringify([
                    { title: 'Connect OBD-II scanner', done: false },
                    { title: 'Read freeze-frame DTCs', done: false },
                    { title: 'Inspect sensor harness', done: false },
                ]),
                checked_in_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -8 })),
                started_at: null,
                completed_at: null,
            },
        ],

        job_card_parts: [
            { id: 1, visit_id: 1, part_id: 1, part_name: 'Synthetic Engine Oil 5W-30 (4L)', qty: 1, unit_price: 1650, total_price: 1650, added_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 1, minutes: 20 })) },
            { id: 2, visit_id: 1, part_id: 3, part_name: 'Spin-On Oil Filter', qty: 1, unit_price: 320, total_price: 320, added_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 1, minutes: 20 })) },
            { id: 3, visit_id: 1, part_id: 7, part_name: 'All-Weather Wiper Blade Pair', qty: 1, unit_price: 650, total_price: 650, added_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 1, minutes: 35 })) },
            { id: 4, visit_id: 4, part_id: 5, part_name: 'Ceramic Front Brake Pad Set', qty: 1, unit_price: 1450, total_price: 1450, added_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -10 })) },
        ],

        invoices: [
            {
                id: 1, invoice_number: `INV-${now.getFullYear()}-0001`, visit_id: 1, customer_id: 1,
                labor_amount: 2499, parts_amount: 2620, discount_amount: 0, taxable_amount: 5119,
                cgst_amount: 460.71, sgst_amount: 460.71, gst_rate: 18, total_amount: 6040.42, paid_amount: 6040.42,
                payment_status: 'paid', payment_method: 'UPI', payment_ref: 'UPI-4329108871',
                issued_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 2 })),
                paid_at: toLocalDateTimeStr(shiftDateTime(now, { days: -7, hours: 2, minutes: 15 })),
            },
            {
                id: 2, invoice_number: `INV-${now.getFullYear()}-0002`, visit_id: 5, customer_id: 4,
                labor_amount: 499, parts_amount: 0, discount_amount: 0, taxable_amount: 499,
                cgst_amount: 44.91, sgst_amount: 44.91, gst_rate: 18, total_amount: 588.82, paid_amount: 0,
                payment_status: 'unpaid', payment_method: 'Pending', payment_ref: '',
                issued_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -10 })),
                paid_at: null,
            },
        ],

        appointments: [
            { id: 1, booking_ref: 'APT-DEMO-101', customer_id: 4, vehicle_id: 4, service_id: 9, preferred_date: tomorrowDate, time_slot: '10:00 - 11:00', notes: 'Annual AC cooling check before summer trip', status: 'confirmed', created_at: nowStr },
            { id: 2, booking_ref: 'APT-DEMO-102', customer_id: 5, vehicle_id: 5, service_id: 6, preferred_date: tomorrowDate, time_slot: '11:00 - 12:00', notes: '30,000 km SUV comprehensive service', status: 'confirmed', created_at: nowStr },
        ],

        notifications: [
            { id: 1, customer_id: 1, visit_id: 2, channel: 'whatsapp', recipient: '+919876543210', subject: 'Service Started - Token S-001', message: 'AutoPulse Station: Your Hyundai i20 (MH12AB1234) Token S-001 is now IN SERVICE with Rajesh Kumar. Est. completion: 60 mins.', dispatch_status: 'sent', gateway_response: 'Seeded demo log', created_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -25 })) },
            { id: 2, customer_id: 4, visit_id: 5, channel: 'sms', recipient: '+919833445566', subject: 'Ready for Pickup - Token W-001', message: 'AutoPulse Station: Your Honda City (MH12GH3456) Token W-001 is READY FOR PICKUP! Invoice Total: ₹588.82.', dispatch_status: 'sent', gateway_response: 'Seeded demo log', created_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -10 })) },
        ],

        customer_queries: [
            {
                id: 1, customer_id: 1, user_id: 6, vehicle_id: 1, visit_id: 2,
                category: 'Repair Issue',
                subject: 'Weak AC cooling during idle traffic',
                message: 'Hi team, while my i20 is in servicing (Token S-001), please also check if AC refrigerant top-up is needed and share estimate.',
                status: 'open',
                reply_text: '',
                replied_by_user_id: null,
                replied_by_name: '',
                replied_by_role: '',
                replied_at: null,
                created_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -14 })),
            },
            {
                id: 2, customer_id: 4, user_id: 7, vehicle_id: 4, visit_id: 5,
                category: 'Billing & Estimate',
                subject: 'Pickup counter timing & UPI payment',
                message: 'Can I pay the ₹588.82 invoice via UPI when I arrive around 5:30 PM?',
                status: 'resolved',
                reply_text: 'Yes, UPI QR and card counter are open until 6:00 PM. Your Honda City (W-001) is parked in Ready Bay 1.',
                replied_by_user_id: 1,
                replied_by_name: 'Vikram Deshmukh (Advisor)',
                replied_by_role: 'admin',
                replied_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -5 })),
                created_at: toLocalDateTimeStr(shiftDateTime(now, { minutes: -9 })),
            },
        ],
    };
}

module.exports = { buildSeedRecords };
