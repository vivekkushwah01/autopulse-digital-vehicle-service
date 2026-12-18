/**
 * Shared Website Client Helpers
 * API fetch wrapper, HTML escaping, INR & time formatting, header/footer hydration, mobile nav toggle
 */

(function (global) {
    'use strict';

    function esc(str) {
        const div = document.createElement('div');
        div.textContent = str == null ? '' : String(str);
        return div.innerHTML;
    }

    function formatInr(amount) {
        const num = Number(amount) || 0;
        const neg = num < 0;
        const fixed = Math.abs(num).toFixed(2);
        const [intPart, decPart] = fixed.split('.');
        let fmtInt = intPart;
        if (intPart.length > 3) {
            const last3 = intPart.slice(-3);
            const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
            fmtInt = rest + ',' + last3;
        }
        return (neg ? '-' : '') + '₹' + fmtInt + '.' + decPart;
    }

    function formatMins(mins) {
        const mTotal = parseInt(mins, 10) || 0;
        if (mTotal <= 0) return 'Now';
        if (mTotal < 60) return mTotal + ' min' + (mTotal === 1 ? '' : 's');
        const h = Math.floor(mTotal / 60);
        const m = mTotal % 60;
        return m > 0 ? h + 'h ' + m + 'm' : h + 'h';
    }

    function formatDt(dt) {
        if (!dt) return '—';
        const d = new Date(String(dt).replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return String(dt);
        return d.toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
    }

    function priorityBadgeHtml(priority) {
        if (priority === 'emergency') return '<span class="badge badge-danger">Emergency</span>';
        if (priority === 'vip') return '<span class="badge badge-vip">VIP</span>';
        return '<span class="badge badge-neutral">Normal</span>';
    }

    function statusBadgeHtml(status, pickupReady, pickedUp) {
        if (status === 'completed') {
            if (Number(pickedUp)) return '<span class="badge badge-neutral">Delivered</span>';
            if (Number(pickupReady)) return '<span class="badge badge-success">Ready for Pickup</span>';
            return '<span class="badge badge-success">Completed</span>';
        }
        if (status === 'in-progress') return '<span class="badge badge-info">In Progress</span>';
        if (status === 'pending') return '<span class="badge badge-warning">Pending</span>';
        if (status === 'cancelled') return '<span class="badge badge-danger">Cancelled</span>';
        return '<span class="badge badge-neutral">' + esc(status) + '</span>';
    }

    function queryStatusBadgeHtml(status) {
        if (status === 'resolved') return '<span class="badge badge-success">Resolved</span>';
        if (status === 'in-review') return '<span class="badge badge-warning">In Review</span>';
        return '<span class="badge badge-danger">Open</span>';
    }

    async function api(url, options = {}) {
        const opts = {
            credentials: 'same-origin',
            headers: {
                Accept: 'application/json',
                ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                ...(options.headers || {}),
            },
            ...options,
        };
        if (opts.body && typeof opts.body !== 'string') {
            opts.body = JSON.stringify(opts.body);
        }
        const res = await fetch(url, opts);
        if (res.status === 401) {
            const currentPage = window.location.pathname.split('/').pop() || 'index.html';
            if (currentPage !== 'login.html' && currentPage !== 'register.html') {
                window.location.href = 'login.html';
            }
        }
        const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response.' }));
        if (!res.ok || data.ok === false) {
            const err = new Error(data.error || 'Request failed (' + res.status + ')');
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    function showFlash(type, message) {
        let stack = document.getElementById('flash-area');
        if (!stack) {
            const container = document.querySelector('.main-wrap .container');
            if (!container) return;
            stack = document.createElement('div');
            stack.id = 'flash-area';
            stack.className = 'flash-stack no-print';
            container.prepend(stack);
        }
        const div = document.createElement('div');
        div.className = 'alert alert-' + type;
        div.innerHTML = '<span>' + esc(message) + '</span><button type="button" class="alert-close" aria-label="Dismiss">&times;</button>';
        div.querySelector('.alert-close').addEventListener('click', () => div.remove());
        stack.prepend(div);
        setTimeout(() => {
            if (div.parentElement) div.remove();
        }, 7000);
    }

    function renderAuthNav(user) {
        const el = document.getElementById('nav-auth-links');
        if (!el) return;
        const current = window.location.pathname.split('/').pop() || 'index.html';

        if (user) {
            let roleLink = '<a href="portal.html" class="nav-link ' + (current === 'portal.html' ? 'active' : '') + '">Customer Portal</a>';
            if (user.role === 'admin') {
                roleLink =
                    '<a href="admin.html" class="nav-link ' + (current === 'admin.html' ? 'active' : '') + '">Admin Dashboard</a>' +
                    '<a href="mechanic.html" class="nav-link ' + (current === 'mechanic.html' ? 'active' : '') + '">Mechanic Dashboard</a>';
            } else if (user.role === 'mechanic') {
                roleLink = '<a href="mechanic.html" class="nav-link ' + (current === 'mechanic.html' ? 'active' : '') + '">Mechanic Dashboard</a>';
            }
            el.innerHTML = roleLink + ' <button type="button" id="btn-nav-logout" class="nav-link nav-pill" style="background:transparent;cursor:pointer;">Sign Out (' + esc(user.username) + ')</button>';
            const btnOut = document.getElementById('btn-nav-logout');
            if (btnOut) {
                btnOut.addEventListener('click', async () => {
                    try {
                        await api('/api/auth/logout', { method: 'POST' });
                    } finally {
                        window.location.href = 'login.html';
                    }
                });
            }
        } else {
            el.innerHTML =
                '<a href="register.html" class="nav-link ' + (current === 'register.html' ? 'active' : '') + '">Register</a>' +
                '<a href="login.html" class="nav-link nav-pill ' + (current === 'login.html' ? 'active' : '') + '">Sign In</a>';
        }
    }

    function initMobileNav() {
        const navToggle = document.getElementById('nav-toggle');
        const siteNav = document.getElementById('site-nav');
        if (!navToggle || !siteNav) return;
        navToggle.addEventListener('click', () => {
            const isOpen = siteNav.classList.toggle('open');
            navToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        });
        siteNav.addEventListener('click', (e) => {
            if (e.target.tagName === 'A') {
                siteNav.classList.remove('open');
                navToggle.setAttribute('aria-expanded', 'false');
            }
        });
    }

    async function hydrateSessionNav() {
        try {
            const data = await api('/api/auth/me');
            renderAuthNav(data.user || null);
            return data;
        } catch {
            renderAuthNav(null);
            return { user: null };
        }
    }

    function hydrateStationFooter(meta) {
        if (!meta) return;
        const map = {
            'brand-station-name': meta.station_name,
            'kiosk-station-title': meta.station_name ? meta.station_name + ' — Live Queue Board' : '',
            'footer-station-name': meta.station_name,
            'footer-copyright-name': meta.station_name,
            'footer-station-address': meta.station_address,
            'footer-station-phone': meta.station_phone ? 'Phone: ' + meta.station_phone : '',
            'footer-station-email': meta.station_email ? 'Email: ' + meta.station_email : '',
            'footer-station-gstin': meta.station_gstin ? 'GSTIN: ' + meta.station_gstin : '',
        };
        for (const [id, val] of Object.entries(map)) {
            const el = document.getElementById(id);
            if (el && val) el.textContent = val;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initMobileNav();
    });

    global.AutoPulse = {
        esc,
        formatInr,
        formatMins,
        formatDt,
        priorityBadgeHtml,
        statusBadgeHtml,
        queryStatusBadgeHtml,
        api,
        showFlash,
        renderAuthNav,
        hydrateSessionNav,
        hydrateStationFooter,
    };
})(window);
