/**
 * Shared Interactive Digital Job Card Renderer & Event Binder
 * Used by both Admin Dashboard (admin.js) and Mechanic Dashboard (mechanic.js)
 */

(function (global) {
    'use strict';
    const A = window.AutoPulse;
    if (!A) return;

    function renderJobCardHtml(visit, inventoryParts, mechanics, isAdmin) {
        const visitId = Number(visit.id);
        let tasks = [];
        try { tasks = JSON.parse(visit.tasks_json || '[]'); } catch { tasks = []; }
        const usedParts = Array.isArray(visit.parts_used) ? visit.parts_used : [];
        const partsSubtotal = usedParts.reduce((s, p) => s + Number(p.total_price || 0), 0);

        let html = '<article class="card mb-3" data-jobcard-id="' + visitId + '">';
        html += '  <div class="card-header">';
        html += '    <div class="flex-wrap">';
        html += '      <span class="token-pill lg">' + A.esc(visit.token_number) + '</span>';
        html += '      <div>';
        html += '        <strong style="font-size:1.05rem;">' + A.esc(visit.plate_number) + ' — ' + A.esc(visit.make_model) + '</strong>';
        html += '        <div class="text-xs text-muted">' + A.esc(visit.vehicle_type) + ' • Owner: <strong>' + A.esc(visit.customer_name) + '</strong> (' + A.esc(visit.customer_phone) + ')</div>';
        html += '      </div>';
        html += '    </div>';
        html += '    <div class="flex-wrap">';
        html += '      ' + A.statusBadgeHtml(visit.status, visit.pickup_ready, visit.picked_up);
        html += '      ' + A.priorityBadgeHtml(visit.priority);
        html += '      <span class="badge badge-neutral">' + A.esc(visit.queue_category) + '</span>';
        html += '    </div>';
        html += '  </div>';

        html += '  <div class="grid grid-2 mb-2" style="background:var(--slate-100);padding:12px;border-radius:var(--radius-sm);">';
        html += '    <div class="text-sm">';
        html += '      <div><strong>Service:</strong> ' + A.esc(visit.service_name) + ' (' + A.esc(A.formatInr(visit.base_price)) + ')</div>';
        html += '      <div><strong>Reason:</strong> ' + A.esc(visit.reason_for_visit || '—') + '</div>';
        html += '      <div><strong>Issues Reported:</strong> ' + A.esc(visit.issues_reported || 'None specified') + '</div>';
        html += '    </div>';
        html += '    <div class="text-sm">';
        html += '      <div><strong>Assigned Mechanic:</strong> ' + (visit.mechanic_name ? A.esc(visit.mechanic_name) : '<span class="badge badge-warning">Unassigned</span>') + '</div>';
        html += '      <div><strong>Checked In:</strong> ' + A.esc(A.formatDt(visit.checked_in_at)) + '</div>';
        html += '      <div><strong>Est. Duration:</strong> ' + Number(visit.est_minutes) + ' mins</div>';
        html += '    </div>';
        html += '  </div>';

        if (isAdmin && visit.status !== 'cancelled') {
            html += '  <div class="flex-wrap mb-2" style="padding:10px;border:1px solid var(--slate-200);border-radius:var(--radius-sm);">';
            html += '    <form class="flex-wrap jc-assign-form" data-visit-id="' + visitId + '" style="flex:1;">';
            html += '      <select name="mechanic_id" class="form-control" style="max-width:290px;">';
            html += '        <option value="">-- Select Mechanic Manually --</option>';
            mechanics.forEach((m) => {
                const sel = Number(visit.assigned_mechanic_id) === Number(m.id) ? 'selected' : '';
                html += '        <option value="' + Number(m.id) + '" ' + sel + '>' + A.esc(m.full_name) + ' (' + A.esc(m.specialty) + ' • ' + Number(m.active_jobs) + ' active • ' + A.esc(m.availability) + ')</option>';
            });
            html += '      </select>';
            html += '      <button type="submit" class="btn btn-outline btn-sm">Assign</button>';
            html += '    </form>';
            html += '    <button type="button" class="btn btn-info btn-sm jc-auto-assign" data-visit-id="' + visitId + '">⚡ Auto-Assign by Skill &amp; Load</button>';
            html += '  </div>';
        }

        html += '  <div class="grid grid-2">';
        // Left column: tasks + notes
        html += '    <div>';
        html += '      <h3 class="text-sm" style="margin:0 0 8px;text-transform:uppercase;color:var(--slate-600);">Task Checklist</h3>';
        html += '      <div class="task-list mb-2">';
        if (tasks.length === 0) {
            html += '        <div class="text-xs text-muted">No tasks yet.</div>';
        } else {
            tasks.forEach((t, idx) => {
                html += '        <div class="task-row ' + (t.done ? 'done' : '') + '">';
                html += '          <span class="text-sm">' + (t.done ? '✅' : '⬜') + ' ' + A.esc(t.title) + '</span>';
                html += '          <button type="button" class="btn btn-outline btn-sm jc-toggle-task" data-visit-id="' + visitId + '" data-task-index="' + idx + '">' + (t.done ? 'Undo' : 'Done') + '</button>';
                html += '        </div>';
            });
        }
        html += '      </div>';

        html += '      <form class="flex-wrap mb-2 jc-add-task-form" data-visit-id="' + visitId + '">';
        html += '        <input type="text" name="title" class="form-control" placeholder="Add new task to job card..." style="flex:1;" required>';
        html += '        <button type="submit" class="btn btn-dark btn-sm">+ Task</button>';
        html += '      </form>';

        html += '      <form class="form-grid jc-notes-form" data-visit-id="' + visitId + '" style="gap:8px;">';
        html += '        <div class="form-grid form-grid-2">';
        html += '          <div class="form-group"><label>Time Estimate (mins)</label><input type="number" name="est_minutes" min="5" max="1440" class="form-control" value="' + Number(visit.est_minutes) + '"></div>';
        html += '          <div class="form-group"><label>Inspection / Mechanic Notes</label><input type="text" name="mechanic_notes" class="form-control" value="' + A.esc(visit.mechanic_notes || '') + '" placeholder="Observations, findings..."></div>';
        html += '        </div>';
        html += '        <button type="submit" class="btn btn-outline btn-sm" style="width:fit-content;">Save Time &amp; Notes</button>';
        html += '      </form>';
        html += '    </div>';

        // Right column: parts used
        html += '    <div>';
        html += '      <h3 class="text-sm" style="margin:0 0 8px;text-transform:uppercase;color:var(--slate-600);">Parts Used (Total: ' + A.esc(A.formatInr(partsSubtotal)) + ')</h3>';
        if (usedParts.length === 0) {
            html += '      <div class="text-sm text-muted mb-2">No spare parts added yet.</div>';
        } else {
            html += '      <div class="table-wrap mb-2"><table><thead><tr><th>Part</th><th>Qty</th><th>Amount</th><th></th></tr></thead><tbody>';
            usedParts.forEach((up) => {
                html += '        <tr>';
                html += '          <td class="text-sm">' + A.esc(up.part_name) + '</td>';
                html += '          <td class="text-sm">' + Number(up.qty) + '</td>';
                html += '          <td class="text-sm"><strong>' + A.esc(A.formatInr(up.total_price)) + '</strong></td>';
                html += '          <td><button type="button" class="btn btn-outline btn-sm jc-remove-part" data-visit-id="' + visitId + '" data-line-id="' + Number(up.id) + '" title="Remove &amp; restore inventory">✕</button></td>';
                html += '        </tr>';
            });
            html += '      </tbody></table></div>';
        }

        html += '      <form class="flex-wrap jc-add-part-form" data-visit-id="' + visitId + '">';
        html += '        <select name="part_id" class="form-control" style="flex:2;min-width:170px;" required>';
        html += '          <option value="">-- Add Part from Inventory --</option>';
        inventoryParts.forEach((ip) => {
            const dis = Number(ip.stock_qty) <= 0 ? 'disabled' : '';
            html += '          <option value="' + Number(ip.id) + '" ' + dis + '>' + A.esc(ip.part_name) + ' (' + A.esc(A.formatInr(ip.unit_price)) + ' • Stock: ' + Number(ip.stock_qty) + ' ' + A.esc(ip.unit_label) + ')</option>';
        });
        html += '        </select>';
        html += '        <input type="number" name="qty" min="1" max="50" value="1" class="form-control" style="width:72px;" required>';
        html += '        <button type="submit" class="btn btn-dark btn-sm">+ Add Part</button>';
        html += '      </form>';
        html += '    </div>';
        html += '  </div>';

        // Action footer
        html += '  <div class="flex-between mt-3" style="padding-top:12px;border-top:1px solid var(--slate-200);">';
        html += '    <div class="flex-wrap">';
        if (visit.status === 'pending') {
            html += '      <button type="button" class="btn btn-info jc-status-btn" data-visit-id="' + visitId + '" data-new-status="in-progress">▶ Start Service</button>';
        }
        if (visit.status === 'in-progress' || visit.status === 'pending') {
            html += '      <button type="button" class="btn btn-success jc-status-btn" data-visit-id="' + visitId + '" data-new-status="completed">✔ Complete &amp; Ready for Pickup</button>';
        }
        if (visit.status === 'completed' && !Number(visit.picked_up)) {
            html += '      <button type="button" class="btn btn-dark jc-status-btn" data-visit-id="' + visitId + '" data-new-status="picked_up">🚗 Mark Picked Up / Delivered</button>';
        }
        if (isAdmin && (visit.status === 'pending' || visit.status === 'in-progress')) {
            html += '      <button type="button" class="btn btn-danger btn-sm jc-status-btn" data-visit-id="' + visitId + '" data-new-status="cancelled">Cancel Token</button>';
        }
        html += '    </div>';

        html += '    <div class="flex-wrap">';
        if (visit.invoice_id) {
            html += '      <a href="invoice.html?id=' + Number(visit.invoice_id) + '" class="btn btn-primary">🧾 View Invoice ' + A.esc(visit.invoice_number) + ' (' + A.esc(A.formatInr(visit.invoice_total)) + ')</a>';
        } else if (isAdmin && visit.status !== 'cancelled') {
            html += '      <button type="button" class="btn btn-outline jc-gen-invoice" data-visit-id="' + visitId + '">🧾 Generate GST Invoice</button>';
        }
        html += '    </div>';
        html += '  </div>';
        html += '</article>';

        return html;
    }

    function wireJobCardEvents(containerEl, onReload) {
        if (!containerEl || containerEl.dataset.jcBound === '1') return;
        containerEl.dataset.jcBound = '1';

        containerEl.addEventListener('click', async (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            const visitId = btn.getAttribute('data-visit-id');
            if (!visitId) return;

            try {
                if (btn.classList.contains('jc-auto-assign')) {
                    const r = await A.api('/api/visits/' + visitId + '/assign', { method: 'POST', body: { mode: 'auto' } });
                    A.showFlash('success', 'Auto-assigned ' + (r.mechanic?.full_name || 'mechanic') + '.');
                    onReload();
                } else if (btn.classList.contains('jc-toggle-task')) {
                    const idx = Number(btn.getAttribute('data-task-index'));
                    await A.api('/api/visits/' + visitId + '/tasks/toggle', { method: 'POST', body: { task_index: idx } });
                    onReload();
                } else if (btn.classList.contains('jc-remove-part')) {
                    const lineId = btn.getAttribute('data-line-id');
                    const r = await A.api('/api/visits/' + visitId + '/parts/' + lineId, { method: 'DELETE' });
                    A.showFlash('info', r.message || 'Part removed.');
                    onReload();
                } else if (btn.classList.contains('jc-status-btn')) {
                    const newStatus = btn.getAttribute('data-new-status');
                    if (newStatus === 'cancelled' && !window.confirm('Cancel this service token and restore parts to inventory?')) return;
                    const r = await A.api('/api/visits/' + visitId + '/status', { method: 'POST', body: { new_status: newStatus } });
                    A.showFlash('success', r.message || 'Status updated.');
                    onReload();
                } else if (btn.classList.contains('jc-gen-invoice')) {
                    await A.api('/api/invoices/generate', { method: 'POST', body: { visit_id: Number(visitId) } });
                    A.showFlash('success', '18% GST Invoice generated.');
                    onReload();
                }
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });

        containerEl.addEventListener('submit', async (e) => {
            const form = e.target;
            const visitId = form.getAttribute('data-visit-id');
            if (!visitId) return;
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(form).entries());

            try {
                if (form.classList.contains('jc-assign-form')) {
                    await A.api('/api/visits/' + visitId + '/assign', { method: 'POST', body: payload });
                    A.showFlash('success', 'Mechanic assigned.');
                    onReload();
                } else if (form.classList.contains('jc-add-task-form')) {
                    await A.api('/api/visits/' + visitId + '/tasks/add', { method: 'POST', body: payload });
                    A.showFlash('success', 'Task added.');
                    onReload();
                } else if (form.classList.contains('jc-notes-form')) {
                    await A.api('/api/visits/' + visitId + '/notes', { method: 'POST', body: payload });
                    A.showFlash('success', 'Time estimate & notes saved.');
                    onReload();
                } else if (form.classList.contains('jc-add-part-form')) {
                    const r = await A.api('/api/visits/' + visitId + '/parts', { method: 'POST', body: payload });
                    A.showFlash('success', r.message || 'Part added.');
                    onReload();
                }
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    global.AutoPulseJobCard = { renderJobCardHtml, wireJobCardEvents };
})(window);
