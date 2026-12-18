/**
 * Live SMS (Twilio), WhatsApp (Twilio / Meta Cloud API), and Email (Webhook)
 * Notification Dispatcher — Native Node.js fetch() with DB Audit Logging
 */

'use strict';

const { formatPhoneE164, toLocalDateTimeStr } = require('./helpers');

async function sendTwilioMessage(settings, toE164, body, isWhatsApp) {
    const sid = String(settings.twilio_sid || '').trim();
    const token = String(settings.twilio_token || '').trim();
    const from = isWhatsApp
        ? String(settings.twilio_whatsapp_from || '').trim()
        : String(settings.twilio_sms_from || '').trim();

    if (!sid || !token || !from) {
        return { status: 'failed', response: 'Twilio credentials not configured in Admin Settings.' };
    }
    if (!toE164) {
        return { status: 'failed', response: 'Customer phone number is empty.' };
    }

    const fromFormatted = isWhatsApp && !from.startsWith('whatsapp:') ? `whatsapp:${from}` : from;
    const toFormatted = isWhatsApp ? `whatsapp:${toE164}` : toE164;
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

    try {
        const auth = Buffer.from(`${sid}:${token}`).toString('base64');
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ From: fromFormatted, To: toFormatted, Body: body }),
            signal: AbortSignal.timeout(5000),
        });
        const text = await res.text();
        let data = {};
        try { data = JSON.parse(text); } catch { /* ignore */ }
        if (res.ok) {
            return { status: 'sent', response: `Twilio HTTP ${res.status} (${data.sid || 'OK'})` };
        }
        return { status: 'failed', response: `Twilio HTTP ${res.status}: ${data.message || text.slice(0, 180)}` };
    } catch (err) {
        return { status: 'failed', response: `Twilio request error: ${err.message}` };
    }
}

async function sendWhatsAppMessage(settings, toE164, body) {
    const waToken = String(settings.wa_cloud_token || '').trim();
    const waPhoneId = String(settings.wa_cloud_phone_id || '').trim();

    if (waToken && waPhoneId) {
        if (!toE164) return { status: 'failed', response: 'Customer phone number is empty.' };
        const digits = toE164.replace(/\D+/g, '');
        const url = `https://graph.facebook.com/v19.0/${encodeURIComponent(waPhoneId)}/messages`;
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${waToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: digits,
                    type: 'text',
                    text: { preview_url: false, body },
                }),
                signal: AbortSignal.timeout(5000),
            });
            const text = await res.text();
            let data = {};
            try { data = JSON.parse(text); } catch { /* ignore */ }
            if (res.ok) {
                const msgId = data.messages?.[0]?.id || 'OK';
                return { status: 'sent', response: `WhatsApp Cloud HTTP ${res.status} (${msgId})` };
            }
            return { status: 'failed', response: `WhatsApp Cloud HTTP ${res.status}: ${data.error?.message || text.slice(0, 180)}` };
        } catch (err) {
            return { status: 'failed', response: `WhatsApp Cloud error: ${err.message}` };
        }
    }

    return sendTwilioMessage(settings, toE164, body, true);
}

async function sendEmailMessage(settings, toEmail, subject, body) {
    const webhookUrl = String(settings.email_webhook_url || '').trim();
    if (!webhookUrl) {
        return { status: 'failed', response: 'Email webhook URL not configured in Admin Settings.' };
    }
    try {
        const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: `${settings.email_from_name || 'AutoPulse'} <${settings.email_from_address || 'noreply@autopulsestation.in'}>`,
                to: toEmail,
                subject,
                text: body,
            }),
            signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
            return { status: 'sent', response: `Email webhook HTTP ${res.status}` };
        }
        const txt = await res.text();
        return { status: 'failed', response: `Email webhook HTTP ${res.status}: ${txt.slice(0, 150)}` };
    } catch (err) {
        return { status: 'failed', response: `Email webhook error: ${err.message}` };
    }
}

async function dispatchCustomerNotifications(db, customerId, visitId, subject, message, channels = ['sms', 'whatsapp', 'email']) {
    const customer = await db.tableGet('customers', customerId);
    if (!customer) return [];

    const settings = await db.getAllSettings();
    const results = [];
    const nowStr = toLocalDateTimeStr();

    for (const channel of channels) {
        let outcome = { status: 'failed', response: 'Unsupported channel' };
        let recipient = '';

        if (channel === 'sms') {
            recipient = formatPhoneE164(customer.phone);
            outcome = await sendTwilioMessage(settings, recipient, message, false);
        } else if (channel === 'whatsapp') {
            recipient = formatPhoneE164(customer.phone);
            outcome = await sendWhatsAppMessage(settings, recipient, message);
        } else if (channel === 'email') {
            recipient = String(customer.email || '').trim();
            if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
                recipient = recipient || 'N/A';
                outcome = { status: 'failed', response: 'Customer email missing or invalid.' };
            } else {
                outcome = await sendEmailMessage(settings, recipient, subject, message);
            }
        }

        await db.tableInsert('notifications', {
            customer_id: Number(customerId),
            visit_id: visitId ? Number(visitId) : null,
            channel,
            recipient,
            subject,
            message,
            dispatch_status: outcome.status,
            gateway_response: outcome.response,
            created_at: nowStr,
        });

        results.push({ channel, ...outcome });
    }

    return results;
}

module.exports = { dispatchCustomerNotifications };
