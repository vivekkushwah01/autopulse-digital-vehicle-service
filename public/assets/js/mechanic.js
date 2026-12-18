/**
 * Mechanic Dashboard Controller (mechanic.html)
 * Shows Mechanic Availability, Assigned Digital Job Cards (tasks/parts/status),
 * AND Customer Queries Inbox (filterable All Queries vs My Assigned Vehicles) with Mechanic Reply!
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    const JC = window.AutoPulseJobCard;
    if (!A || !JC) return;

    let mechData = null;
    let queryFilter = 'all'; // 'all' | 'mine'

    const jobsHost = document.getElementById('mech-jobs-host');
    const queriesHost = document.getElementById('mech-queries-host');
    const availSelect = document.getElementById('mech-availability');

    function renderMechanic(d) {
        mechData = d;
        const u = d.user;
        document.getElementById('mech-title').textContent = 'Welcome, ' + u.full_name;
        document.getElementById('mech-specialty').textContent = 'Mechanic Dashboard • Specialty: ' + u.specialty;
        if (availSelect) availSelect.value = u.availability;

        // Assigned Job Cards
        if (jobsHost) {
            if (!d.job_cards || d.job_cards.length === 0) {
                jobsHost.innerHTML = '<div class="card mb-3"><h2 class="card-title">No Active Job Cards Assigned</h2><p class="text-sm text-muted">When the service advisor assigns a vehicle to you, its Digital Job Card appears here automatically.</p></div>';
            } else {
                jobsHost.innerHTML = d.job_cards.map((job) => JC.renderJobCardHtml(job, d.inventory, [], false)).join('');
            }
        }

        // Customer Queries Visible on Mechanic Dashboard
        if (queriesHost) {
            const allQ = d.queries || [];
            const filtered = queryFilter === 'mine' ? allQ.filter((q) => q.assigned_to_me) : allQ;
            const openCount = allQ.filter((q) => q.status !== 'resolved').length;
            const cntBadge = document.getElementById('mech-open-queries-badge');
            if (cntBadge) cntBadge.textContent = openCount + ' Open';

            if (filtered.length === 0) {
                queriesHost.innerHTML = '<p class="text-sm text-muted">No customer queries match this filter.</p>';
            } else {
                queriesHost.innerHTML = filtered.map((q) => {
                    let h = '<div class="query-card status-' + A.esc(q.status) + '">';
                    h += '  <div class="flex-between">';
                    h += '    <div class="flex-wrap">' + A.queryStatusBadgeHtml(q.status) + ' <span class="badge badge-neutral">' + A.esc(q.category) + '</span> <strong>' + A.esc(q.customer_name) + '</strong> <span class="text-xs text-muted">(' + A.esc(q.customer_phone) + ')</span>';
                    if (q.token_number) h += ' <span class="token-pill" style="font-size:0.78rem;padding:2px 7px;">' + A.esc(q.token_number) + '</span>';
                    if (q.plate_number) h += ' <span class="badge badge-info">' + A.esc(q.plate_number) + '</span>';
                    if (q.assigned_to_me) h += ' <span class="badge badge-vip">Assigned to You</span>';
                    h += '    </div>';
                    h += '    <span class="text-xs text-muted">' + A.esc(A.formatDt(q.created_at)) + '</span>';
                    h += '  </div>';
                    h += '  <strong style="display:block;margin-top:6px;">' + A.esc(q.subject) + '</strong>';
                    h += '  <div class="text-sm mt-1">' + A.esc(q.message) + '</div>';
                    if (q.reply_text) {
                        h += '  <div class="query-reply-box"><div class="text-xs text-muted"><strong>Reply by ' + A.esc(q.replied_by_name) + ' (' + A.esc(q.replied_by_role) + ')</strong> • ' + A.esc(A.formatDt(q.replied_at)) + '</div><div class="text-sm mt-1">' + A.esc(q.reply_text) + '</div></div>';
                    }
                    h += '  <form class="flex-wrap mt-2 mech-query-reply-form" data-query-id="' + Number(q.id) + '">';
                    h += '    <input type="text" name="reply_text" class="form-control" style="flex:2;min-width:200px;" placeholder="Write mechanic reply or inspection update..." value="' + A.esc(q.reply_text || '') + '">';
                    h += '    <select name="status" class="form-control" style="width:130px;">';
                    ['open', 'in-review', 'resolved'].forEach((st) => {
                        h += '      <option value="' + st + '" ' + (q.status === st ? 'selected' : '') + '>' + st + '</option>';
                    });
                    h += '    </select>';
                    h += '    <button type="submit" class="btn btn-dark btn-sm">Reply</button>';
                    h += '  </form>';
                    h += '</div>';
                    return h;
                }).join('');
            }
        }
    }

    async function loadMechanicDashboard() {
        try {
            const data = await A.api('/api/mechanic/dashboard');
            renderMechanic(data);
        } catch (err) {
            if (err.status === 401 || err.status === 403) {
                A.showFlash('warning', 'Mechanic sign-in required. Redirecting...');
                setTimeout(() => { window.location.href = 'login.html'; }, 800);
            } else {
                A.showFlash('error', err.message);
            }
        }
    }

    if (jobsHost) {
        JC.wireJobCardEvents(jobsHost, loadMechanicDashboard);
    }

    if (availSelect) {
        availSelect.addEventListener('change', async () => {
            try {
                await A.api('/api/mechanic/availability', { method: 'POST', body: { availability: availSelect.value } });
                A.showFlash('success', 'Your availability is now ' + availSelect.value.toUpperCase() + '.');
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    document.querySelectorAll('[data-mech-qfilter]').forEach((btn) => {
        btn.addEventListener('click', () => {
            queryFilter = btn.getAttribute('data-mech-qfilter') || 'all';
            document.querySelectorAll('[data-mech-qfilter]').forEach((b) => b.classList.toggle('active', b === btn));
            if (mechData) renderMechanic(mechData);
        });
    });

    if (queriesHost) {
        queriesHost.addEventListener('submit', async (e) => {
            const form = e.target;
            if (!form.classList.contains('mech-query-reply-form')) return;
            e.preventDefault();
            const qid = form.getAttribute('data-query-id');
            const payload = Object.fromEntries(new FormData(form).entries());
            try {
                await A.api('/api/queries/' + qid + '/reply', { method: 'POST', body: payload });
                A.showFlash('success', 'Mechanic response saved & sent to customer.');
                loadMechanicDashboard();
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    A.hydrateSessionNav().then(() => {
        loadMechanicDashboard();
        setInterval(loadMechanicDashboard, 12000);
    });
})();
