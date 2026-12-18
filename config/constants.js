/**
 * Application Constants & Defaults
 * Digital Vehicle Service Station & Queue Tracker (Node.js Backend, Zero Installs)
 */

'use strict';

const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

module.exports = {
    PORT: Number(process.env.PORT || 3000),
    HOST: process.env.HOST || '',
    APP_NAME: 'Digital Vehicle Service Station & Queue Tracker',
    APP_SHORT_NAME: 'AutoPulse Station',

    ROOT_DIR,
    PUBLIC_DIR: path.join(ROOT_DIR, 'public'),
    DB_SQLITE_PATH: path.join(ROOT_DIR, 'database', 'database.sqlite'),
    SCHEMA_PATH: path.join(ROOT_DIR, 'database', 'schema.sql'),

    CURRENCY_SYMBOL: '₹',
    GST_RATE_PERCENT: 18.0, // 9% CGST + 9% SGST

    SLOT_START_HOUR: 9,  // 09:00 AM
    SLOT_END_HOUR: 18,   // Last slot: 05:00 PM - 06:00 PM
    SLOT_CAPACITY: 3,

    QUEUE_CATEGORIES: {
        Washing: { prefix: 'W', label: 'Washing & Detailing', color: '#0284c7' },
        Servicing: { prefix: 'S', label: 'Periodic Servicing', color: '#059669' },
        Repairs: { prefix: 'R', label: 'Mechanical Repairs', color: '#d97706' },
        Diagnostics: { prefix: 'D', label: 'Diagnostics & Electrical', color: '#7c3aed' },
    },

    VEHICLE_TYPES: [
        'Two-Wheeler',
        'Hatchback / Sedan',
        'SUV / MPV',
        'Commercial',
    ],

    PRIORITY_LEVELS: {
        normal: 'Normal',
        vip: 'VIP Customer',
        emergency: 'Emergency Repair',
    },

    QUERY_CATEGORIES: [
        'General Question',
        'Service Status',
        'Repair Issue',
        'Billing & Estimate',
        'Urgent Help',
    ],

    DEFAULT_SETTINGS: {
        station_name: 'AutoPulse Digital Service Station',
        station_address: 'Plot 42, Auto Nagar Industrial Estate, Pune - 411001',
        station_phone: '+91 98200 11223',
        station_email: 'service@autopulsestation.in',
        station_gstin: '27AABCA1234D1Z5',
        gst_rate: '18',
        admin_invite_code: '',
        mechanic_invite_code: '',
        twilio_sid: '',
        twilio_token: '',
        twilio_sms_from: '',
        twilio_whatsapp_from: '',
        wa_cloud_token: '',
        wa_cloud_phone_id: '',
        email_webhook_url: '',
        email_from_address: 'noreply@autopulsestation.in',
        email_from_name: 'AutoPulse Service Station',
    },
};
