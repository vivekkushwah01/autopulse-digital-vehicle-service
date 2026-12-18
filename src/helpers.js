/**
 * Formatting, Normalization, Date/Time, Slot & GST Calculation Helpers
 */

'use strict';

const constants = require('../config/constants');

function pad2(n) {
    return String(n).padStart(2, '0');
}

function toLocalDateStr(date = new Date()) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function toLocalDateTimeStr(date = new Date()) {
    return `${toLocalDateStr(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function shiftDateTime(baseDate, { days = 0, hours = 0, minutes = 0 } = {}) {
    const d = new Date(baseDate.getTime());
    if (days) d.setDate(d.getDate() + days);
    if (hours) d.setHours(d.getHours() + hours);
    if (minutes) d.setMinutes(d.getMinutes() + minutes);
    return d;
}

function formatTime12h(date = new Date()) {
    let h = date.getHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${pad2(h)}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())} ${ampm}`;
}

function formatInr(amount) {
    const num = Number(amount) || 0;
    const negative = num < 0;
    const fixed = Math.abs(num).toFixed(2);
    const [intPart, decPart] = fixed.split('.');
    let formattedInt = intPart;
    if (intPart.length > 3) {
        const lastThree = intPart.slice(-3);
        const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
        formattedInt = `${rest},${lastThree}`;
    }
    return `${negative ? '-' : ''}${constants.CURRENCY_SYMBOL}${formattedInt}.${decPart}`;
}

function formatMinutes(mins) {
    const mTotal = parseInt(mins, 10) || 0;
    if (mTotal <= 0) return 'Now';
    if (mTotal < 60) return `${mTotal} min${mTotal === 1 ? '' : 's'}`;
    const h = Math.floor(mTotal / 60);
    const m = mTotal % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function normalizePhoneLast10(phone) {
    const digits = String(phone || '').replace(/\D+/g, '');
    return digits.length > 10 ? digits.slice(-10) : digits;
}

function formatPhoneE164(phone) {
    const trimmed = String(phone || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('+')) {
        return '+' + trimmed.replace(/\D+/g, '');
    }
    const digits = trimmed.replace(/\D+/g, '');
    if (digits.length === 10) return '+91' + digits;
    if (digits.length === 11 && digits.startsWith('0')) return '+91' + digits.slice(1);
    return digits ? '+' + digits : '';
}

function normalizePlate(plate) {
    return String(plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function customerLiveStatusInfo(visit, queuePos = null, estWaitMins = null) {
    const status = visit.status;
    const pickedUp = Boolean(Number(visit.picked_up));

    if (status === 'completed') {
        if (pickedUp) {
            return {
                headline: 'Vehicle delivered — thank you for visiting!',
                subtext: `Completed at ${visit.completed_at || ''}`,
                tone: 'neutral',
            };
        }
        return {
            headline: 'Ready for pickup',
            subtext: 'Service is complete! Please proceed to the billing counter to collect your vehicle.',
            tone: 'success',
        };
    }

    if (status === 'in-progress') {
        const mech = visit.mechanic_name ? ` by ${visit.mechanic_name}` : '';
        return {
            headline: `Your vehicle is being serviced${mech}`,
            subtext: `Estimated work duration: ${formatMinutes(visit.est_minutes)}`,
            tone: 'info',
        };
    }

    if (status === 'cancelled') {
        return {
            headline: 'Visit cancelled',
            subtext: 'Please contact the service desk if you need assistance.',
            tone: 'danger',
        };
    }

    const posText = queuePos !== null ? `Position #${queuePos} in ${visit.queue_category} queue` : `Waiting in ${visit.queue_category} queue`;
    const waitText = estWaitMins !== null ? `Estimated wait: ${formatMinutes(estWaitMins)}` : 'Waiting for next available bay';
    return {
        headline: 'Checked in — awaiting service bay',
        subtext: `${posText} • ${waitText}`,
        tone: 'warning',
    };
}

function calculateGstTotals(labor, parts, discount = 0, gstRate = constants.GST_RATE_PERCENT) {
    const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
    const gross = Math.max(0, round2(Number(labor || 0) + Number(parts || 0)));
    const disc = Math.max(0, Math.min(gross, round2(Number(discount || 0))));
    const taxable = round2(gross - disc);
    const halfRate = Number(gstRate) / 2;
    const cgst = round2(taxable * (halfRate / 100));
    const sgst = round2(taxable * (halfRate / 100));
    const total = round2(taxable + cgst + sgst);

    return {
        labor_amount: round2(labor),
        parts_amount: round2(parts),
        discount_amount: disc,
        taxable_amount: taxable,
        cgst_amount: cgst,
        sgst_amount: sgst,
        gst_rate: Number(gstRate),
        total_amount: total,
    };
}

function formatSlotHour12(hour24) {
    const ampm = hour24 >= 12 ? 'PM' : 'AM';
    const h12 = hour24 % 12 || 12;
    return `${pad2(h12)}:00 ${ampm}`;
}

async function getAvailableSlots(db, dateStr) {
    const allAppts = await db.tableAll('appointments');
    const counts = {};
    for (const ap of allAppts) {
        if (ap.preferred_date === dateStr && (ap.status === 'confirmed' || ap.status === 'checked_in')) {
            counts[ap.time_slot] = (counts[ap.time_slot] || 0) + 1;
        }
    }

    const now = new Date();
    const today = toLocalDateStr(now);
    const currentHour = now.getHours();
    const slots = [];

    for (let h = constants.SLOT_START_HOUR; h < constants.SLOT_END_HOUR; h++) {
        const slot = `${pad2(h)}:00 - ${pad2(h + 1)}:00`;
        const booked = counts[slot] || 0;
        const remaining = Math.max(0, constants.SLOT_CAPACITY - booked);
        const isPast = dateStr < today || (dateStr === today && h <= currentHour);

        slots.push({
            slot,
            display: `${formatSlotHour12(h)} – ${formatSlotHour12(h + 1)}`,
            booked,
            capacity: constants.SLOT_CAPACITY,
            remaining: isPast ? 0 : remaining,
            available: !isPast && remaining > 0,
            is_past: isPast,
        });
    }

    return slots;
}

module.exports = {
    toLocalDateStr,
    toLocalDateTimeStr,
    shiftDateTime,
    formatTime12h,
    formatInr,
    formatMinutes,
    normalizePhoneLast10,
    formatPhoneE164,
    normalizePlate,
    customerLiveStatusInfo,
    calculateGstTotals,
    getAvailableSlots,
};
