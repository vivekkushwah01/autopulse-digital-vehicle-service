/**
 * Security Helpers: scrypt password hashing, timing-safe check, signed HTTP session cookies
 */

'use strict';

const crypto = require('node:crypto');

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
    return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
    if (!stored || typeof stored !== 'string' || !stored.includes(':')) {
        return false;
    }
    const [salt, keyHex] = stored.split(':');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
}

function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
}

function parseCookies(cookieHeader) {
    const out = {};
    if (!cookieHeader || typeof cookieHeader !== 'string') return out;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
        const idx = part.indexOf('=');
        if (idx <= 0) continue;
        const name = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        try {
            out[name] = decodeURIComponent(val);
        } catch {
            out[name] = val;
        }
    }
    return out;
}

function buildSessionCookie(token, maxAgeSeconds = 60 * 60 * 24 * 7) {
    return `autopulse_sid=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function clearSessionCookie() {
    return 'autopulse_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
}

async function getCurrentAuth(db, req, toLocalDateTimeStr) {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies.autopulse_sid;
    if (!token) return null;
    const sess = await db.sessionGet(token);
    if (!sess) return null;
    if (sess.expires_at && sess.expires_at < toLocalDateTimeStr()) {
        await db.sessionDelete(token);
        return null;
    }
    const user = await db.tableGet('users', sess.user_id);
    if (!user || Number(user.is_active) !== 1) return null;
    return { user, token };
}

module.exports = {
    hashPassword,
    verifyPassword,
    generateSessionToken,
    parseCookies,
    buildSessionCookie,
    clearSessionCookie,
    getCurrentAuth,
};
