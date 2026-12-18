/**
 * Unified Login & Mobile-Number Registration Client Logic (login.html & register.html)
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    if (!A) return;

    A.hydrateSessionNav().then((data) => {
        if (data?.user) {
            const target = data.user.role === 'admin' ? 'admin.html' : (data.user.role === 'mechanic' ? 'mechanic.html' : 'index.html');
            window.location.href = target;
        }
    });

    // ---------- Unified Sign In Form ----------
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(loginForm).entries());
            try {
                const res = await A.api('/api/auth/login', { method: 'POST', body: payload });
                window.location.href = res.redirect || 'index.html';
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    // ---------- Unified Mobile-Number Registration (User & Mechanic) ----------
    const regForm = document.getElementById('unified-register-form');
    if (regForm) {
        const typeSel = document.getElementById('reg-account-type');
        const mechFields = document.getElementById('reg-mechanic-fields');
        const custFields = document.getElementById('reg-customer-fields');

        function syncRoleFields() {
            const isMech = typeSel && typeSel.value === 'mechanic';
            if (mechFields) mechFields.style.display = isMech ? 'flex' : 'none';
            if (custFields) custFields.style.display = isMech ? 'none' : 'grid';
        }

        if (typeSel) {
            const qpRole = new URLSearchParams(window.location.search).get('role');
            if (qpRole === 'mechanic' || qpRole === 'user') typeSel.value = qpRole;
            typeSel.addEventListener('change', syncRoleFields);
            syncRoleFields();
        }

        regForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(regForm).entries());
            if (payload.password !== payload.confirm_password) {
                A.showFlash('error', 'Passwords do not match.');
                return;
            }
            delete payload.confirm_password;
            try {
                const res = await A.api('/api/auth/register', { method: 'POST', body: payload });
                window.location.href = res.redirect || 'index.html';
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }
})();
