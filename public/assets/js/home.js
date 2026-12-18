/**
 * Homepage Live Queue Board, Quick Lookup, Lobby TV Mode, Chime & Public Service Catalog
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    const queueRoot = document.getElementById('live-queue-board');
    if (!queueRoot || !A) return;

    let activeCategory = 'ALL';
    let chimeEnabled = false;
    let lastServingTokens = '';
    let hasLoadedOnce = false;
    let lastSnapshot = null;

    const btnKiosk = document.getElementById('btn-toggle-kiosk');
    const btnExitKiosk = document.getElementById('btn-exit-kiosk');
    const btnChime = document.getElementById('btn-toggle-chime');
    const lastUpdatedEl = document.getElementById('queue-last-updated');
    const kioskClockEl = document.getElementById('kiosk-clock');
    const lookupForm = document.getElementById('quick-lookup-form');
    const lookupInput = document.getElementById('lookup');
    const btnClearLookup = document.getElementById('btn-clear-lookup');
    const lookupResultEl = document.getElementById('quick-lookup-result');
    const catalogTbody = document.getElementById('public-catalog-tbody');

    const urlParams = new URLSearchParams(window.location.search);
    let activeLookupQuery = (urlParams.get('lookup') || '').trim();
    if (lookupInput && activeLookupQuery) lookupInput.value = activeLookupQuery;
    if (btnClearLookup) btnClearLookup.style.display = activeLookupQuery ? 'inline-flex' : 'none';

    function playChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const now = ctx.currentTime;
            [587.33, 880.0].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + idx * 0.16);
                gain.gain.setValueAtTime(0.001, now + idx * 0.16);
                gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.38);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.16);
                osc.stop(now + idx * 0.16 + 0.4);
            });
        } catch {
            // Audio blocked until user gesture
        }
    }

    function toggleKiosk(force) {
        const enable = typeof force === 'boolean' ? force : !document.body.classList.contains('kiosk-mode');
        document.body.classList.toggle('kiosk-mode', enable);
        if (btnKiosk) btnKiosk.textContent = enable ? 'Exit TV Display' : '📺 TV Display Mode';
    }

    if (btnKiosk) btnKiosk.addEventListener('click', () => toggleKiosk());
    if (btnExitKiosk) btnExitKiosk.addEventListener('click', () => toggleKiosk(false));

    if (btnChime) {
        btnChime.addEventListener('click', () => {
            chimeEnabled = !chimeEnabled;
            btnChime.textContent = chimeEnabled ? '🔔 Chime: ON' : '🔕 Chime: OFF';
            if (chimeEnabled) playChime();
        });
    }

    document.querySelectorAll('[data-queue-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
            activeCategory = btn.getAttribute('data-queue-filter') || 'ALL';
            document.querySelectorAll('[data-queue-filter]').forEach((b) => b.classList.toggle('active', b === btn));
            if (lastSnapshot) renderQueueCards(lastSnapshot);
            else fetchQueueSnapshot();
        });
    });

    if (lookupForm && lookupInput) {
        lookupForm.addEventListener('submit', (e) => {
            e.preventDefault();
            activeLookupQuery = lookupInput.value.trim();
            const nextUrl = activeLookupQuery ? 'index.html?lookup=' + encodeURIComponent(activeLookupQuery) : 'index.html';
            if (window.history?.replaceState) window.history.replaceState(null, '', nextUrl);
            if (btnClearLookup) btnClearLookup.style.display = activeLookupQuery ? 'inline-flex' : 'none';
            fetchQueueSnapshot();
        });
    }

    if (btnClearLookup && lookupInput) {
        btnClearLookup.addEventListener('click', () => {
            activeLookupQuery = '';
            lookupInput.value = '';
            btnClearLookup.style.display = 'none';
            if (lookupResultEl) lookupResultEl.innerHTML = '';
            if (window.history?.replaceState) window.history.replaceState(null, '', 'index.html');
            fetchQueueSnapshot();
        });
    }

    function syncMetaAndCatalog(data) {
        A.hydrateStationFooter(data);
        A.renderAuthNav(data.user || null);
        if (data.station_name) {
            document.title = data.station_name + ' — Digital Vehicle Service Station & Queue Tracker';
        }

        if (catalogTbody && Array.isArray(data.catalog)) {
            if (data.catalog.length === 0) {
                catalogTbody.innerHTML = '<tr><td colspan="5" class="text-sm text-muted">No active services configured.</td></tr>';
            } else {
                catalogTbody.innerHTML = data.catalog.map((srv) =>
                    '<tr>' +
                    '  <td><strong>' + A.esc(srv.name) + '</strong><div class="text-xs text-muted">' + A.esc(srv.description) + '</div></td>' +
                    '  <td><span class="badge badge-neutral">' + A.esc(srv.category) + '</span></td>' +
                    '  <td class="text-sm">' + A.esc(srv.vehicle_type) + '</td>' +
                    '  <td class="text-sm">' + A.esc(srv.formatted_duration) + '</td>' +
                    '  <td><strong>' + A.esc(srv.formatted_price) + '</strong></td>' +
                    '</tr>'
                ).join('');
            }
        }

        if (lookupResultEl) {
            if (!data.lookup || !activeLookupQuery) {
                lookupResultEl.innerHTML = '';
            } else if (data.lookup.found && data.lookup.visit && data.lookup.status_info) {
                const v = data.lookup.visit;
                const info = data.lookup.status_info;
                lookupResultEl.innerHTML =
                    '<div class="status-spotlight tone-' + A.esc(info.tone) + ' mt-2" style="margin-bottom:0;">' +
                    '  <div class="flex-between">' +
                    '    <div>' +
                    '      <div class="flex-wrap mb-1">' +
                    '        <span class="token-pill lg">' + A.esc(v.token_number) + '</span> ' +
                             A.statusBadgeHtml(v.status, v.pickup_ready, v.picked_up) + ' ' +
                             A.priorityBadgeHtml(v.priority) +
                    '      </div>' +
                    '      <strong style="font-size:1.05rem;">' + A.esc(info.headline) + '</strong>' +
                    '      <div class="text-sm text-muted mt-1">' + A.esc(info.subtext) + '</div>' +
                    '      <div class="text-xs text-muted mt-1">Vehicle: <strong>' + A.esc(v.plate_number) + '</strong> (' + A.esc(v.make_model) + ') • Service: ' + A.esc(v.service_name) + '</div>' +
                    '    </div>' +
                    '    <a href="portal.html" class="btn btn-dark btn-sm">Open Customer Portal →</a>' +
                    '  </div>' +
                    '</div>';
            } else {
                lookupResultEl.innerHTML =
                    '<div class="alert alert-warning mt-2" style="margin-bottom:0;">' +
                    '  <span>No active visit found today for <strong>' + A.esc(data.lookup.query) + '</strong>. Log in to the <a href="portal.html"><strong>Customer Portal</strong></a> for service history and invoices.</span>' +
                    '</div>';
            }
        }
    }

    function renderQueueCards(snapshot) {
        lastSnapshot = snapshot;
        const counts = snapshot.counts || {};
        const elP = document.getElementById('kpi-pending');
        const elI = document.getElementById('kpi-inprogress');
        const elC = document.getElementById('kpi-completed');
        const elR = document.getElementById('kpi-ready');
        if (elP) elP.textContent = counts.pending ?? 0;
        if (elI) elI.textContent = counts.in_progress ?? 0;
        if (elC) elC.textContent = counts.completed ?? 0;
        if (elR) elR.textContent = counts.ready ?? 0;

        if (lastUpdatedEl) lastUpdatedEl.textContent = 'Updated ' + (snapshot.generated_at || '');
        if (kioskClockEl) kioskClockEl.textContent = snapshot.generated_at || '';

        const servingTokenList = [];
        const queues = snapshot.queues || {};
        let html = '';

        Object.keys(queues).forEach((cat) => {
            if (activeCategory !== 'ALL' && activeCategory !== cat) return;
            const q = queues[cat];
            const inProgress = q.in_progress || [];
            const pending = q.pending || [];
            const readyList = (q.completed || []).filter((c) => !Number(c.picked_up));

            inProgress.forEach((j) => servingTokenList.push(j.token_number));

            html += '<div class="queue-lane">';
            html += '  <div class="queue-lane-head" style="border-left: 6px solid ' + A.esc(q.color) + ';">';
            html += '    <h3>' + A.esc(q.category) + ' <span class="badge badge-neutral">' + A.esc(q.bays) + ' Bay' + (q.bays > 1 ? 's' : '') + '</span></h3>';
            html += '    <span class="badge badge-warning">Est. Next Wait: ' + A.esc(A.formatMins(q.next_wait_mins)) + '</span>';
            html += '  </div>';

            html += '  <div class="queue-section">';
            html += '    <div class="queue-section-label">Now Serving (' + inProgress.length + ')</div>';
            if (inProgress.length === 0) {
                html += '    <div class="text-sm text-muted">Bay open — ready for next token.</div>';
            } else {
                inProgress.forEach((job) => {
                    html += '    <div class="queue-item is-serving">';
                    html += '      <div>';
                    html += '        <span class="token-pill lg">' + A.esc(job.token_number) + '</span>';
                    html += '        <div class="mt-1"><strong>' + A.esc(job.plate_number) + '</strong> • ' + A.esc(job.make_model) + '</div>';
                    html += '        <div class="text-xs text-muted">' + A.esc(job.service_name) + (job.mechanic_name ? ' • Tech: ' + A.esc(job.mechanic_name) : '') + '</div>';
                    html += '      </div>';
                    html += '      <div style="text-align:right">';
                    html += '        <span class="badge badge-info">In Service</span>';
                    html += '        <div class="mt-1">' + A.priorityBadgeHtml(job.priority) + '</div>';
                    html += '        <div class="text-xs text-muted mt-1">~' + A.esc(A.formatMins(job.remaining_mins)) + ' left</div>';
                    html += '      </div>';
                    html += '    </div>';
                });
            }
            html += '  </div>';

            html += '  <div class="queue-section">';
            html += '    <div class="queue-section-label">Upcoming Tokens (' + pending.length + ')</div>';
            if (pending.length === 0) {
                html += '    <div class="text-sm text-muted">No vehicles waiting in this queue.</div>';
            } else {
                pending.forEach((job) => {
                    const cls = job.priority === 'emergency' ? 'is-emergency' : (job.priority === 'vip' ? 'is-vip' : '');
                    html += '    <div class="queue-item ' + cls + '">';
                    html += '      <div>';
                    html += '        <div class="flex-wrap">';
                    html += '          <span class="token-pill">' + A.esc(job.token_number) + '</span>';
                    html += '          ' + A.priorityBadgeHtml(job.priority);
                    html += '          <span class="text-xs text-muted">#' + A.esc(job.queue_position) + ' in line</span>';
                    html += '        </div>';
                    html += '        <div class="mt-1 text-sm"><strong>' + A.esc(job.plate_number) + '</strong> • ' + A.esc(job.service_name) + '</div>';
                    html += '      </div>';
                    html += '      <div style="text-align:right; flex-shrink:0;">';
                    html += '        <strong class="text-sm">' + A.esc(A.formatMins(job.est_wait_mins)) + '</strong>';
                    html += '        <div class="text-xs text-muted">Est. wait</div>';
                    html += '      </div>';
                    html += '    </div>';
                });
            }
            html += '  </div>';

            if (readyList.length > 0) {
                html += '  <div class="queue-section">';
                html += '    <div class="queue-section-label">Ready for Pickup (' + readyList.length + ')</div>';
                readyList.forEach((job) => {
                    html += '    <div class="queue-item is-ready">';
                    html += '      <div><span class="token-pill">' + A.esc(job.token_number) + '</span> <strong class="text-sm">' + A.esc(job.plate_number) + '</strong></div>';
                    html += '      <span class="badge badge-success">Ready</span>';
                    html += '    </div>';
                });
                html += '  </div>';
            }
            html += '</div>';
        });

        queueRoot.innerHTML = html;

        const currentTokenSig = servingTokenList.sort().join(',');
        if (lastServingTokens !== '' && currentTokenSig !== lastServingTokens && chimeEnabled) {
            playChime();
        }
        lastServingTokens = currentTokenSig;
    }

    async function fetchQueueSnapshot() {
        const endpoint = activeLookupQuery ? '/api/queue?lookup=' + encodeURIComponent(activeLookupQuery) : '/api/queue';
        try {
            const data = await A.api(endpoint);
            hasLoadedOnce = true;
            syncMetaAndCatalog(data);
            renderQueueCards(data.snapshot);
        } catch (err) {
            if (err && err.status === 401) {
                window.location.href = 'login.html';
                return;
            }
            if (!hasLoadedOnce) {
                const isFile = window.location.protocol === 'file:';
                queueRoot.innerHTML =
                    '<div class="card" style="grid-column:1 / -1;">' +
                    '  <div class="alert alert-warning" style="margin-bottom:0;">' +
                    (isFile
                        ? '<span>You opened this file directly via <code>file://</code>. Start the Node.js server (<code>node server.js</code>) and open <a href="http://localhost:3000"><strong>http://localhost:3000</strong></a> instead.</span>'
                        : '<span>Live queue data requires running the Node.js server (<code>node server.js</code>) and opening <strong>http://localhost:3000</strong>.</span>') +
                    '  </div>' +
                    '</div>';
                if (lastUpdatedEl) lastUpdatedEl.textContent = 'Offline / Node server not detected';
            }
        }
    }

    fetchQueueSnapshot();
    setInterval(fetchQueueSnapshot, 5000);
})();
