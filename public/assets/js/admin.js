/**
 * Admin & Staff Dashboard Controller (admin.html)
 * Tabs: overview, queries, checkin, appointments, jobcards, inventory, catalog, billing, settings
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    const JC = window.AutoPulseJobCard;
    if (!A || !JC) return;

    let activeTab = new URLSearchParams(window.location.search).get('tab') || 'overview';
    let selectedVisitId = Number(new URLSearchParams(window.location.search).get('visit_id') || 0);
    let dashData = null;

    const tabsNav = document.getElementById('admin-tabs');
    const panelsContainer = document.getElementById('admin-tab-content');

    function setTab(tabName, visitId = null) {
        activeTab = tabName;
        if (visitId !== null) selectedVisitId = Number(visitId);
        const url = 'admin.html?tab=' + encodeURIComponent(activeTab) + (selectedVisitId > 0 ? '&visit_id=' + selectedVisitId : '');
        if (window.history?.replaceState) window.history.replaceState(null, '', url);
        if (tabsNav) {
            tabsNav.querySelectorAll('[data-tab]').forEach((b) => {
                b.classList.toggle('active', b.getAttribute('data-tab') === activeTab);
            });
        }
        if (dashData) renderActiveTab();
    }

    function renderKpis(d) {
        const k = d.kpis || {};
        document.getElementById('admin-kpi-pending').textContent = k.pending ?? 0;
        document.getElementById('admin-kpi-inservice').textContent = 'In Service: ' + (k.in_progress ?? 0) + ' • Ready: ' + (k.ready ?? 0);
        document.getElementById('admin-kpi-completed').textContent = k.completed ?? 0;
        document.getElementById('admin-kpi-queries').textContent = k.open_queries_count ?? 0;
        document.getElementById('admin-kpi-lowstock').textContent = k.low_stock_count ?? 0;
        document.getElementById('admin-kpi-revenue').textContent = A.formatInr(k.today_revenue ?? 0);

        const qBadge = document.getElementById('tab-queries-badge');
        if (qBadge) qBadge.textContent = k.open_queries_count > 0 ? ' (' + k.open_queries_count + ' Open)' : '';
        const invBadge = document.getElementById('tab-inv-badge');
        if (invBadge) invBadge.textContent = k.low_stock_count > 0 ? ' (' + k.low_stock_count + ' Low)' : '';
    }

    function renderOverview(d) {
        let html = '<section class="card mb-3"><div class="card-header"><h2 class="card-title">👨‍🔧 Mechanic Availability &amp; Workload</h2></div><div class="grid grid-4">';
        d.mechanics.forEach((m) => {
            const cls = m.availability === 'available' ? 'badge-success' : (m.availability === 'busy' ? 'badge-info' : 'badge-neutral');
            html += '<div class="queue-item" style="margin:0;flex-direction:column;">';
            html += '  <div class="flex-between" style="width:100%;"><strong>' + A.esc(m.full_name) + '</strong><span class="badge ' + cls + '">' + A.esc(m.availability) + '</span></div>';
            html += '  <div class="text-xs text-muted mt-1">Skill: <strong>' + A.esc(m.specialty) + '</strong> • Active Jobs: <strong>' + Number(m.active_jobs) + '</strong></div>';
            html += '</div>';
        });
        html += '</div></section>';

        html += '<section class="grid grid-2">';
        Object.entries(d.snapshot.queues).forEach(([cat, q]) => {
            const activeList = [
                ...(q.in_progress || []),
                ...(q.pending || []),
                ...((q.completed || []).filter((c) => !Number(c.picked_up))),
            ];
            html += '<div class="queue-lane">';
            html += '  <div class="queue-lane-head" style="border-left:6px solid ' + A.esc(q.color) + ';">';
            html += '    <h3>' + A.esc(cat) + ' Queue</h3>';
            html += '    <span class="badge badge-warning">Wait: ' + A.esc(A.formatMins(q.next_wait_mins)) + '</span>';
            html += '  </div><div class="queue-section">';
            if (activeList.length === 0) {
                html += '<div class="text-sm text-muted">No active vehicles in this queue today.</div>';
            } else {
                activeList.forEach((job) => {
                    const cls = job.status === 'in-progress' ? 'is-serving' : (job.status === 'completed' ? 'is-ready' : '');
                    html += '<div class="queue-item ' + cls + '"><div style="flex:1;">';
                    html += '  <div class="flex-wrap"><span class="token-pill">' + A.esc(job.token_number) + '</span> ' + A.statusBadgeHtml(job.status, job.pickup_ready, job.picked_up) + ' ' + A.priorityBadgeHtml(job.priority) + '</div>';
                    html += '  <div class="mt-1 text-sm"><strong>' + A.esc(job.plate_number) + '</strong> • ' + A.esc(job.customer_name) + ' (' + A.esc(job.make_model) + ')</div>';
                    html += '  <div class="text-xs text-muted">' + A.esc(job.service_name) + ' • Tech: ' + (job.mechanic_name ? '<strong>' + A.esc(job.mechanic_name) + '</strong>' : '<span style="color:var(--red-600);font-weight:700;">Unassigned</span>') + '</div>';
                    html += '  <div class="flex-wrap mt-2">';
                    html += '    <button type="button" class="btn btn-outline btn-sm adm-open-jc" data-visit-id="' + Number(job.id) + '">📋 Job Card</button>';
                    if (!job.assigned_mechanic_id) {
                        html += '    <button type="button" class="btn btn-info btn-sm adm-auto-assign" data-visit-id="' + Number(job.id) + '">⚡ Auto-Assign</button>';
                    }
                    if (job.status === 'pending') {
                        html += '    <button type="button" class="btn btn-primary btn-sm adm-status-btn" data-visit-id="' + Number(job.id) + '" data-status="in-progress">▶ Start</button>';
                    } else if (job.status === 'in-progress') {
                        html += '    <button type="button" class="btn btn-success btn-sm adm-status-btn" data-visit-id="' + Number(job.id) + '" data-status="completed">✔ Complete</button>';
                    } else if (job.invoice_id) {
                        html += '    <a href="invoice.html?id=' + Number(job.invoice_id) + '" class="btn btn-dark btn-sm">🧾 Invoice</a>';
                    }
                    html += '  </div></div></div>';
                });
            }
            html += '</div></div>';
        });
        html += '</section>';
        return html;
    }

    function renderQueries(d) {
        const qs = d.queries || [];
        let html = '<section class="card"><div class="card-header"><div><h2 class="card-title">💬 Customer Service Queries &amp; Inquiries</h2><p class="text-xs text-muted" style="margin:2px 0 0;">Queries submitted by logged-in users appear here and on Mechanic Dashboards in real time.</p></div></div>';
        if (qs.length === 0) {
            html += '<p class="text-sm text-muted">No customer queries submitted yet.</p>';
        } else {
            qs.forEach((q) => {
                html += '<div class="query-card status-' + A.esc(q.status) + '">';
                html += '  <div class="flex-between">';
                html += '    <div class="flex-wrap">' + A.queryStatusBadgeHtml(q.status) + ' <span class="badge badge-neutral">' + A.esc(q.category) + '</span> <strong>' + A.esc(q.customer_name) + '</strong> <span class="text-xs text-muted">(' + A.esc(q.customer_phone) + ')</span>';
                if (q.token_number) html += ' <span class="token-pill" style="font-size:0.78rem;padding:2px 7px;">' + A.esc(q.token_number) + '</span>';
                if (q.plate_number) html += ' <span class="badge badge-info">' + A.esc(q.plate_number) + '</span>';
                if (q.assigned_mechanic_name) html += ' <span class="text-xs text-muted">Tech: <strong>' + A.esc(q.assigned_mechanic_name) + '</strong></span>';
                html += '    </div>';
                html += '    <span class="text-xs text-muted">' + A.esc(A.formatDt(q.created_at)) + '</span>';
                html += '  </div>';
                html += '  <strong style="display:block;margin-top:6px;">' + A.esc(q.subject) + '</strong>';
                html += '  <div class="text-sm mt-1">' + A.esc(q.message) + '</div>';
                if (q.reply_text) {
                    html += '  <div class="query-reply-box"><div class="text-xs text-muted"><strong>Reply by ' + A.esc(q.replied_by_name) + ' (' + A.esc(q.replied_by_role) + ')</strong> • ' + A.esc(A.formatDt(q.replied_at)) + '</div><div class="text-sm mt-1">' + A.esc(q.reply_text) + '</div></div>';
                }
                html += '  <form class="flex-wrap mt-2 adm-query-reply-form" data-query-id="' + Number(q.id) + '">';
                html += '    <input type="text" name="reply_text" class="form-control" style="flex:2;min-width:220px;" placeholder="Write reply to customer..." value="' + A.esc(q.reply_text || '') + '">';
                html += '    <select name="status" class="form-control" style="width:140px;">';
                ['open', 'in-review', 'resolved'].forEach((st) => {
                    html += '      <option value="' + st + '" ' + (q.status === st ? 'selected' : '') + '>' + st + '</option>';
                });
                html += '    </select>';
                html += '    <button type="submit" class="btn btn-dark btn-sm">Send Reply</button>';
                html += '  </form>';
                html += '</div>';
            });
        }
        html += '</section>';
        return html;
    }

    function renderCheckin(d) {
        let html = '<section class="card"><div class="card-header"><h2 class="card-title">🚗 Vehicle Check-In &amp; Auto Token Generation</h2></div>';
        html += '<form id="adm-checkin-form" class="form-grid form-grid-2">';
        html += '  <div class="form-group" style="grid-column:1 / -1;"><label>Returning Vehicle</label><select id="adm-existing-veh" name="existing_vehicle_id" class="form-control"><option value="0">+ Register New Customer &amp; Vehicle Below</option>';
        d.vehicles.forEach((v) => {
            html += '<option value="' + Number(v.id) + '">' + A.esc(v.plate_number) + ' — ' + A.esc(v.make_model) + ' | ' + A.esc(v.customer_name) + ' (' + A.esc(v.customer_phone) + ')' + (v.is_vip ? ' [VIP]' : '') + '</option>';
        });
        html += '  </select></div>';

        html += '  <div id="adm-new-cust-fields" class="form-grid form-grid-2" style="grid-column:1 / -1;">';
        html += '    <div class="form-group"><label>Customer Name *</label><input type="text" name="full_name" class="form-control" placeholder="e.g. Sneha Joshi"></div>';
        html += '    <div class="form-group"><label>Mobile Number *</label><input type="tel" name="phone" class="form-control" placeholder="e.g. 9890012345"></div>';
        html += '    <div class="form-group"><label>Email Address</label><input type="email" name="email" class="form-control" placeholder="customer@example.com"></div>';
        html += '    <div class="form-group"><label>Vehicle Plate Number *</label><input type="text" name="plate_number" class="form-control" placeholder="e.g. MH12XY9988"></div>';
        html += '    <div class="form-group"><label>Vehicle Type</label><select name="vehicle_type" class="form-control"><option value="Hatchback / Sedan">Hatchback / Sedan</option><option value="Two-Wheeler">Two-Wheeler</option><option value="SUV / MPV">SUV / MPV</option><option value="Commercial">Commercial</option></select></div>';
        html += '    <div class="form-group"><label>Make &amp; Model *</label><input type="text" name="make_model" class="form-control" placeholder="e.g. Maruti Baleno"></div>';
        html += '    <div class="form-group"><label>Odometer (km) &amp; Color</label><div class="flex-wrap"><input type="number" name="odometer_km" class="form-control" placeholder="km" style="flex:1;"><input type="text" name="color" class="form-control" placeholder="Color" style="flex:1;"></div></div>';
        html += '    <div class="form-group" style="justify-content:end;"><label class="checkbox-row"><input type="checkbox" name="is_vip" value="1"> Mark Customer as VIP</label></div>';
        html += '  </div>';

        html += '  <hr style="grid-column:1 / -1;border:none;border-top:1px solid var(--slate-200);width:100%;">';
        html += '  <div class="form-group"><label>Service Type (Selects Queue) *</label><select name="service_id" class="form-control" required>';
        d.catalog.filter((s) => Number(s.is_active) === 1).forEach((s) => {
            html += '<option value="' + Number(s.id) + '">[' + A.esc(s.category) + '] ' + A.esc(s.name) + ' — ' + A.esc(A.formatInr(s.base_price)) + ' (' + Number(s.est_minutes) + ' mins)</option>';
        });
        html += '  </select></div>';
        html += '  <div class="form-group"><label>Queue Priority *</label><select name="priority" class="form-control"><option value="normal">Normal (FIFO)</option><option value="vip">VIP Priority</option><option value="emergency">Emergency Repair (Top)</option></select></div>';
        html += '  <div class="form-group"><label>Mechanic Assignment</label><select name="mechanic_assign" class="form-control"><option value="auto">⚡ Auto-Assign by Skill &amp; Load</option><option value="none">Leave Unassigned</option>';
        d.mechanics.forEach((m) => {
            html += '<option value="' + Number(m.id) + '">' + A.esc(m.full_name) + ' (' + A.esc(m.specialty) + ' • ' + Number(m.active_jobs) + ' active)</option>';
        });
        html += '  </select></div>';
        html += '  <div class="form-group"><label>Reason for Visit</label><input type="text" name="reason_for_visit" class="form-control" placeholder="e.g. 20,000 km service"></div>';
        html += '  <div class="form-group" style="grid-column:1 / -1;"><label>Issues Reported</label><textarea name="issues_reported" class="form-control" placeholder="Noises, warning lights, requests..."></textarea></div>';
        html += '  <button type="submit" class="btn btn-primary" style="grid-column:1 / -1;font-size:1rem;">Check In Vehicle &amp; Generate Queue Token</button>';
        html += '</form></section>';
        return html;
    }

    function renderAppointments(d) {
        let html = '<section class="card"><div class="card-header"><h2 class="card-title">📅 Online Appointments Queue Conversion</h2></div><div class="table-wrap"><table><thead><tr><th>Ref</th><th>Date &amp; Slot</th><th>Customer &amp; Vehicle</th><th>Service &amp; Notes</th><th>Status</th><th>Actions</th></tr></thead><tbody>';
        d.appointments.forEach((ap) => {
            const cls = ap.status === 'confirmed' ? 'badge-success' : (ap.status === 'checked_in' ? 'badge-info' : 'badge-neutral');
            html += '<tr>';
            html += '  <td class="font-mono"><strong>' + A.esc(ap.booking_ref) + '</strong></td>';
            html += '  <td><strong>' + A.esc(ap.preferred_date) + '</strong><div class="text-xs text-muted">' + A.esc(ap.time_slot) + '</div></td>';
            html += '  <td><strong>' + A.esc(ap.customer_name) + '</strong>' + (ap.is_vip ? ' <span class="badge badge-vip">VIP</span>' : '') + '<div class="text-xs text-muted">' + A.esc(ap.customer_phone) + ' • <strong>' + A.esc(ap.plate_number) + '</strong> (' + A.esc(ap.make_model) + ')</div></td>';
            html += '  <td><strong>' + A.esc(ap.service_name) + '</strong> <span class="badge badge-neutral">' + A.esc(ap.category) + '</span><div class="text-xs text-muted">' + A.esc(ap.notes) + '</div></td>';
            html += '  <td><span class="badge ' + cls + '">' + A.esc(ap.status.replace('_', ' ')) + '</span></td>';
            html += '  <td>' + (ap.status === 'confirmed'
                ? '<div class="flex-wrap"><button type="button" class="btn btn-primary btn-sm adm-appt-checkin" data-appt-id="' + Number(ap.id) + '">Check In &amp; Issue Token</button> <button type="button" class="btn btn-outline btn-sm adm-appt-cancel" data-appt-id="' + Number(ap.id) + '">Cancel</button></div>'
                : '<span class="text-xs text-muted">—</span>') + '</td>';
            html += '</tr>';
        });
        html += '</tbody></table></div></section>';
        return html;
    }

    function renderJobCards(d) {
        const visits = d.job_cards || [];
        let active = visits.find((v) => Number(v.id) === selectedVisitId) || visits[0] || null;
        if (active) selectedVisitId = Number(active.id);

        let html = '<section class="card mb-3"><div class="card-header"><h2 class="card-title">📋 Select Digital Job Card</h2></div><div class="tabs-bar" style="margin-bottom:0;">';
        visits.forEach((v) => {
            const actCls = active && Number(v.id) === Number(active.id) ? 'active' : '';
            html += '<button type="button" class="tab-btn ' + actCls + ' adm-select-jc" data-visit-id="' + Number(v.id) + '">' + A.esc(v.token_number) + ' • ' + A.esc(v.plate_number) + ' (' + A.esc(v.status) + ')</button>';
        });
        html += '</div></section>';

        if (active) {
            if (active.status === 'pending' || active.status === 'in-progress') {
                html += '<div class="card mb-2" style="padding:10px 14px;"><form id="adm-priority-form" data-visit-id="' + Number(active.id) + '" class="flex-wrap">';
                html += '  <strong class="text-sm">Override Priority:</strong>';
                html += '  <select name="priority" class="form-control" style="width:auto;">';
                [['normal', 'Normal'], ['vip', 'VIP Customer'], ['emergency', 'Emergency Repair']].forEach(([k, l]) => {
                    html += '<option value="' + k + '" ' + (active.priority === k ? 'selected' : '') + '>' + l + '</option>';
                });
                html += '  </select><button type="submit" class="btn btn-outline btn-sm">Update Priority</button>';
                html += '</form></div>';
            }
            html += '<div id="adm-jobcard-host">' + JC.renderJobCardHtml(active, d.inventory, d.mechanics, true) + '</div>';
        } else {
            html += '<div class="card"><p class="text-muted">No job cards available yet.</p></div>';
        }
        return html;
    }

    function renderInventory(d) {
        let html = '';
        if (d.kpis.low_stock_count > 0) {
            html += '<div class="alert alert-danger mb-3"><span>⚠️ <strong>Low-Stock Alert:</strong> ' + d.kpis.low_stock_count + ' part(s) are at or below minimum stock threshold!</span></div>';
        }
        html += '<div class="grid grid-2 mb-3">';
        html += '<section class="card"><div class="card-header"><h2 class="card-title">➕ Add New Spare Part</h2></div><form id="adm-add-part-form" class="form-grid form-grid-2">';
        html += '  <div class="form-group"><label>SKU *</label><input type="text" name="sku" class="form-control" placeholder="FLT-CAB-09" required></div>';
        html += '  <div class="form-group"><label>Part Name *</label><input type="text" name="part_name" class="form-control" placeholder="HEPA Cabin Filter" required></div>';
        html += '  <div class="form-group"><label>Category</label><input type="text" name="category" class="form-control" value="Filters"></div>';
        html += '  <div class="form-group"><label>Unit Price (₹)</label><input type="number" step="0.01" min="0" name="unit_price" class="form-control" required></div>';
        html += '  <div class="form-group"><label>Initial Stock Qty</label><input type="number" min="0" name="stock_qty" class="form-control" value="10" required></div>';
        html += '  <div class="form-group"><label>Min Alert &amp; Unit</label><div class="flex-wrap"><input type="number" min="1" name="min_threshold" class="form-control" value="5" style="flex:1;"><input type="text" name="unit_label" class="form-control" value="pcs" style="flex:1;"></div></div>';
        html += '  <button type="submit" class="btn btn-primary" style="grid-column:1 / -1;">Add Part to Inventory</button>';
        html += '</form></section>';

        html += '<section class="card"><div class="card-header"><h2 class="card-title">🔎 Quick Filter Inventory</h2></div>';
        html += '<input type="search" id="adm-inv-search" class="form-control" placeholder="Filter by SKU, part name, or category...">';
        html += '<p class="text-xs text-muted mt-2">Stock updates automatically in real time as mechanics add/remove parts on Digital Job Cards.</p></section></div>';

        html += '<section class="card"><div class="table-wrap"><table id="adm-inv-table"><thead><tr><th>SKU</th><th>Part Name &amp; Category</th><th>Unit Price</th><th>Available Stock</th><th>Restock / Price</th></tr></thead><tbody>';
        d.inventory.forEach((p) => {
            const isLow = Number(p.stock_qty) <= Number(p.min_threshold);
            html += '<tr style="' + (isLow ? 'background:#fef2f2;' : '') + '">';
            html += '  <td class="font-mono text-sm"><strong>' + A.esc(p.sku) + '</strong></td>';
            html += '  <td><strong>' + A.esc(p.part_name) + '</strong><div class="text-xs text-muted">' + A.esc(p.category) + ' • Min Alert: ' + Number(p.min_threshold) + ' ' + A.esc(p.unit_label) + '</div></td>';
            html += '  <td><strong>' + A.esc(A.formatInr(p.unit_price)) + '</strong></td>';
            html += '  <td><span class="badge ' + (isLow ? 'badge-danger' : 'badge-success') + '">' + Number(p.stock_qty) + ' ' + A.esc(p.unit_label) + (isLow ? ' • LOW' : '') + '</span></td>';
            html += '  <td><form class="flex-wrap adm-restock-form" data-part-id="' + Number(p.id) + '"><input type="number" name="add_qty" class="form-control" style="width:76px;min-height:34px;" value="5"><input type="number" step="0.01" name="unit_price" class="form-control" style="width:92px;min-height:34px;" value="' + Number(p.unit_price) + '"><button type="submit" class="btn btn-dark btn-sm">Update</button></form></td>';
            html += '</tr>';
        });
        html += '</tbody></table></div></section>';
        return html;
    }

    function renderCatalog(d) {
        let html = '<section class="card mb-3"><div class="card-header"><h2 class="card-title">➕ Add Service to Catalog</h2></div>';
        html += '<form id="adm-add-service-form" class="form-grid form-grid-3">';
        html += '  <div class="form-group"><label>Service Name *</label><input type="text" name="name" class="form-control" placeholder="e.g. Wheel Alignment" required></div>';
        html += '  <div class="form-group"><label>Queue Category *</label><select name="category" class="form-control"><option value="Washing">Washing</option><option value="Servicing">Servicing</option><option value="Repairs">Repairs</option><option value="Diagnostics">Diagnostics</option></select></div>';
        html += '  <div class="form-group"><label>Vehicle Type</label><select name="vehicle_type" class="form-control"><option value="All">All</option><option value="Two-Wheeler">Two-Wheeler</option><option value="Hatchback / Sedan">Hatchback / Sedan</option><option value="SUV / MPV">SUV / MPV</option><option value="Commercial">Commercial</option></select></div>';
        html += '  <div class="form-group"><label>Base Labor Price (₹) *</label><input type="number" step="0.01" min="0" name="base_price" class="form-control" required></div>';
        html += '  <div class="form-group"><label>Estimated Mins *</label><input type="number" min="5" name="est_minutes" class="form-control" value="45" required></div>';
        html += '  <div class="form-group"><label>Description</label><input type="text" name="description" class="form-control" placeholder="Included checks..."></div>';
        html += '  <button type="submit" class="btn btn-primary" style="grid-column:1 / -1;">Add Service Item</button>';
        html += '</form></section>';

        html += '<section class="card"><div class="table-wrap"><table><thead><tr><th>Service</th><th>Queue</th><th>Vehicle Type</th><th>Est. Time</th><th>Base Price</th><th>Status</th></tr></thead><tbody>';
        d.catalog.forEach((s) => {
            html += '<tr>';
            html += '  <td><strong>' + A.esc(s.name) + '</strong><div class="text-xs text-muted">' + A.esc(s.description) + '</div></td>';
            html += '  <td><span class="badge badge-neutral">' + A.esc(s.category) + '</span></td>';
            html += '  <td class="text-sm">' + A.esc(s.vehicle_type) + '</td>';
            html += '  <td class="text-sm">' + Number(s.est_minutes) + ' mins</td>';
            html += '  <td><strong>' + A.esc(A.formatInr(s.base_price)) + '</strong></td>';
            html += '  <td><button type="button" class="btn btn-sm ' + (Number(s.is_active) ? 'btn-success' : 'btn-outline') + ' adm-toggle-srv" data-service-id="' + Number(s.id) + '">' + (Number(s.is_active) ? 'Active' : 'Disabled') + '</button></td>';
            html += '</tr>';
        });
        html += '</tbody></table></div></section>';
        return html;
    }

    function renderBilling(d) {
        let html = '';
        if (d.unbilled_visits.length > 0) {
            html += '<section class="card mb-3"><div class="card-header"><h2 class="card-title">🧾 Generate New 18% GST Invoice</h2></div>';
            html += '<form id="adm-gen-inv-form" class="form-grid form-grid-3" style="align-items:end;">';
            html += '  <div class="form-group"><label>Service Visit / Token</label><select name="visit_id" class="form-control" required>';
            d.unbilled_visits.forEach((uv) => {
                html += '<option value="' + Number(uv.id) + '">' + A.esc(uv.token_number) + ' — ' + A.esc(uv.plate_number) + ' (' + A.esc(uv.customer_name) + ' • Base ' + A.esc(A.formatInr(uv.base_price)) + ')</option>';
            });
            html += '  </select></div>';
            html += '  <div class="form-group"><label>Discount (₹, optional)</label><input type="number" step="0.01" min="0" name="discount_amount" class="form-control" value="0"></div>';
            html += '  <button type="submit" class="btn btn-primary">Generate GST Invoice</button>';
            html += '</form></section>';
        }

        html += '<section class="card"><div class="card-header"><h2 class="card-title">💳 Digital GST Invoices &amp; Payment Tracking</h2><input type="search" id="adm-inv-filter" class="form-control" style="max-width:260px;min-height:36px;" placeholder="Filter invoice / plate..."></div>';
        html += '<div class="table-wrap"><table id="adm-invoices-table"><thead><tr><th>Invoice #</th><th>Customer &amp; Vehicle</th><th>GST Breakdown</th><th>Total &amp; Status</th><th>Record Payment</th></tr></thead><tbody>';
        d.invoices.forEach((inv) => {
            const pCls = inv.payment_status === 'paid' ? 'badge-success' : (inv.payment_status === 'partial' ? 'badge-warning' : 'badge-danger');
            html += '<tr>';
            html += '  <td><strong class="font-mono">' + A.esc(inv.invoice_number) + '</strong><div class="text-xs text-muted">Token ' + A.esc(inv.token_number) + ' • ' + A.esc(A.formatDt(inv.issued_at)) + '</div><div class="mt-1"><a href="invoice.html?id=' + Number(inv.id) + '" class="btn btn-outline btn-sm">🖨️ Print / PDF</a></div></td>';
            html += '  <td class="text-sm"><strong>' + A.esc(inv.customer_name) + '</strong><div class="text-xs text-muted">' + A.esc(inv.plate_number) + ' • ' + A.esc(inv.make_model) + '</div></td>';
            html += '  <td class="text-xs"><div>Labor: ' + A.esc(A.formatInr(inv.labor_amount)) + ' | Parts: ' + A.esc(A.formatInr(inv.parts_amount)) + '</div>' + (Number(inv.discount_amount) > 0 ? '<div>Discount: -' + A.esc(A.formatInr(inv.discount_amount)) + '</div>' : '') + '<div>CGST+SGST (' + Number(inv.gst_rate) + '%): ' + A.esc(A.formatInr(Number(inv.cgst_amount) + Number(inv.sgst_amount))) + '</div></td>';
            html += '  <td><strong style="font-size:1rem;">' + A.esc(A.formatInr(inv.total_amount)) + '</strong><div class="mt-1"><span class="badge ' + pCls + '">' + A.esc(inv.payment_status.toUpperCase()) + '</span> <span class="text-xs text-muted">Paid: ' + A.esc(A.formatInr(inv.paid_amount)) + '</span></div></td>';
            html += '  <td><form class="flex-wrap adm-pay-form" data-invoice-id="' + Number(inv.id) + '"><input type="number" step="0.01" min="0" name="paid_amount" class="form-control" style="width:105px;min-height:34px;" value="' + Number(inv.total_amount) + '"><select name="payment_method" class="form-control" style="width:92px;min-height:34px;">';
            ['UPI', 'Cash', 'Card'].forEach((pm) => {
                html += '<option value="' + pm + '" ' + (inv.payment_method === pm ? 'selected' : '') + '>' + pm + '</option>';
            });
            html += '  </select><input type="text" name="payment_ref" class="form-control" style="width:110px;min-height:34px;" placeholder="Txn Ref" value="' + A.esc(inv.payment_ref || '') + '"><button type="submit" class="btn btn-success btn-sm">Save Pay</button></form></td>';
            html += '</tr>';
        });
        html += '</tbody></table></div></section>';
        return html;
    }

    function renderSettings(d) {
        const s = d.settings || {};
        let html = '<div class="grid grid-2">';
        html += '<section class="card"><div class="card-header"><h2 class="card-title">⚙️ Station Profile, Invite Codes &amp; Notification Gateways</h2></div>';
        html += '<form id="adm-settings-form" class="form-grid">';
        html += '  <div class="form-group"><label>Station Name</label><input type="text" name="station_name" class="form-control" value="' + A.esc(s.station_name) + '"></div>';
        html += '  <div class="form-grid form-grid-2">';
        html += '    <div class="form-group"><label>Station Phone</label><input type="text" name="station_phone" class="form-control" value="' + A.esc(s.station_phone) + '"></div>';
        html += '    <div class="form-group"><label>Station Email</label><input type="email" name="station_email" class="form-control" value="' + A.esc(s.station_email) + '"></div>';
        html += '  </div>';
        html += '  <div class="form-grid form-grid-2">';
        html += '    <div class="form-group"><label>Station Address</label><input type="text" name="station_address" class="form-control" value="' + A.esc(s.station_address) + '"></div>';
        html += '    <div class="form-group"><label>GSTIN &amp; GST (%)</label><div class="flex-wrap"><input type="text" name="station_gstin" class="form-control" value="' + A.esc(s.station_gstin) + '" style="flex:2;"><input type="number" step="0.1" name="gst_rate" class="form-control" value="' + A.esc(s.gst_rate) + '" style="flex:1;"></div></div>';
        html += '  </div>';
        html += '  <hr style="border:none;border-top:1px solid var(--slate-200);width:100%;">';
        html += '  <strong class="text-sm">Twilio SMS &amp; WhatsApp (Node fetch)</strong>';
        html += '  <div class="form-grid form-grid-2">';
        html += '    <div class="form-group"><label>Twilio Account SID</label><input type="text" name="twilio_sid" class="form-control" value="' + A.esc(s.twilio_sid) + '"></div>';
        html += '    <div class="form-group"><label>Twilio Auth Token</label><input type="password" name="twilio_token" class="form-control" value="' + A.esc(s.twilio_token) + '"></div>';
        html += '    <div class="form-group"><label>Twilio SMS From</label><input type="text" name="twilio_sms_from" class="form-control" value="' + A.esc(s.twilio_sms_from) + '"></div>';
        html += '    <div class="form-group"><label>Twilio WhatsApp From</label><input type="text" name="twilio_whatsapp_from" class="form-control" value="' + A.esc(s.twilio_whatsapp_from) + '"></div>';
        html += '  </div>';
        html += '  <strong class="text-sm">Meta WhatsApp Cloud API &amp; Email Webhook</strong>';
        html += '  <div class="form-grid form-grid-2">';
        html += '    <div class="form-group"><label>WhatsApp Cloud Phone ID</label><input type="text" name="wa_cloud_phone_id" class="form-control" value="' + A.esc(s.wa_cloud_phone_id) + '"></div>';
        html += '    <div class="form-group"><label>WhatsApp Cloud Token</label><input type="password" name="wa_cloud_token" class="form-control" value="' + A.esc(s.wa_cloud_token) + '"></div>';
        html += '    <div class="form-group"><label>Email Webhook URL</label><input type="url" name="email_webhook_url" class="form-control" value="' + A.esc(s.email_webhook_url) + '" placeholder="https://..."></div>';
        html += '    <div class="form-group"><label>From Email</label><input type="email" name="email_from_address" class="form-control" value="' + A.esc(s.email_from_address) + '"></div>';
        html += '  </div>';
        html += '  <button type="submit" class="btn btn-primary">Save Settings</button>';
        html += '</form></section>';

        html += '<div style="display:flex;flex-direction:column;gap:14px;">';
        html += '<section class="card"><div class="card-header"><h2 class="card-title">👥 Registered Staff Roster</h2><a href="index.html" class="btn btn-outline btn-sm">Live Queue</a></div><div class="table-wrap"><table><thead><tr><th>Name &amp; Role</th><th>Skill</th><th>Status</th></tr></thead><tbody>';
        d.staff_roster.forEach((st) => {
            html += '<tr><td><strong>' + A.esc(st.full_name) + '</strong><div class="text-xs text-muted">@' + A.esc(st.username) + ' • ' + A.esc(st.role.toUpperCase()) + '</div></td>';
            html += '<td class="text-sm">' + A.esc(st.specialty) + '</td>';
            html += '<td><select class="form-control adm-staff-avail" data-staff-id="' + Number(st.id) + '" style="min-height:34px;">';
            ['available', 'busy', 'off-duty'].forEach((av) => {
                html += '<option value="' + av + '" ' + (st.availability === av ? 'selected' : '') + '>' + av + '</option>';
            });
            html += '</select></td></tr>';
        });
        html += '</tbody></table></div></section>';

        html += '<section class="card"><div class="card-header"><h2 class="card-title">📡 Notification Dispatch Log</h2></div><div class="table-wrap" style="max-height:340px;overflow-y:auto;"><table><thead><tr><th>Channel</th><th>Customer</th><th>Gateway Response</th></tr></thead><tbody>';
        d.notifications.forEach((nl) => {
            html += '<tr><td><span class="badge badge-info">' + A.esc(String(nl.channel).toUpperCase()) + '</span></td>';
            html += '<td class="text-xs"><strong>' + A.esc(nl.customer_name) + '</strong><div>' + A.esc(nl.recipient) + '</div></td>';
            html += '<td class="text-xs"><span class="badge ' + (nl.dispatch_status === 'sent' ? 'badge-success' : 'badge-warning') + '">' + A.esc(nl.dispatch_status) + '</span><div class="text-muted mt-1">' + A.esc(nl.gateway_response) + '</div></td></tr>';
        });
        html += '</tbody></table></div></section></div></div>';
        return html;
    }

    function renderActiveTab() {
        if (!dashData || !panelsContainer) return;
        let html = '';
        if (activeTab === 'overview') html = renderOverview(dashData);
        else if (activeTab === 'queries') html = renderQueries(dashData);
        else if (activeTab === 'checkin') html = renderCheckin(dashData);
        else if (activeTab === 'appointments') html = renderAppointments(dashData);
        else if (activeTab === 'jobcards') html = renderJobCards(dashData);
        else if (activeTab === 'inventory') html = renderInventory(dashData);
        else if (activeTab === 'catalog') html = renderCatalog(dashData);
        else if (activeTab === 'billing') html = renderBilling(dashData);
        else if (activeTab === 'settings') html = renderSettings(dashData);

        panelsContainer.innerHTML = html;

        // Wire dynamic bindings for active tab
        if (activeTab === 'jobcards') {
            const host = document.getElementById('adm-jobcard-host');
            if (host) JC.wireJobCardEvents(host, loadAdminDashboard);
        }

        const existingVehSel = document.getElementById('adm-existing-veh');
        const newCustBox = document.getElementById('adm-new-cust-fields');
        if (existingVehSel && newCustBox) {
            const syncVis = () => { newCustBox.style.display = existingVehSel.value !== '0' ? 'none' : 'grid'; };
            existingVehSel.addEventListener('change', syncVis);
            syncVis();
        }

        const invSearch = document.getElementById('adm-inv-search');
        if (invSearch) {
            invSearch.addEventListener('input', () => {
                const q = invSearch.value.trim().toLowerCase();
                document.querySelectorAll('#adm-inv-table tbody tr').forEach((tr) => {
                    tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
                });
            });
        }

        const invFilter = document.getElementById('adm-inv-filter');
        if (invFilter) {
            invFilter.addEventListener('input', () => {
                const q = invFilter.value.trim().toLowerCase();
                document.querySelectorAll('#adm-invoices-table tbody tr').forEach((tr) => {
                    tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
                });
            });
        }
    }

    async function loadAdminDashboard() {
        try {
            dashData = await A.api('/api/admin/dashboard');
            renderKpis(dashData);
            renderActiveTab();
        } catch (err) {
            if (err.status === 401 || err.status === 403) {
                A.showFlash('warning', 'Admin sign-in required. Redirecting to login...');
                setTimeout(() => { window.location.href = 'login.html'; }, 800);
            } else {
                A.showFlash('error', err.message);
            }
        }
    }

    // Delegated Click & Submit Handlers on Admin Container
    if (tabsNav) {
        tabsNav.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-tab]');
            if (btn) setTab(btn.getAttribute('data-tab'));
        });
    }

    if (panelsContainer) {
        panelsContainer.addEventListener('click', async (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;

            try {
                if (btn.classList.contains('adm-open-jc')) {
                    setTab('jobcards', Number(btn.getAttribute('data-visit-id')));
                } else if (btn.classList.contains('adm-select-jc')) {
                    setTab('jobcards', Number(btn.getAttribute('data-visit-id')));
                } else if (btn.classList.contains('adm-auto-assign')) {
                    const vid = btn.getAttribute('data-visit-id');
                    const r = await A.api('/api/visits/' + vid + '/assign', { method: 'POST', body: { mode: 'auto' } });
                    A.showFlash('success', 'Assigned ' + (r.mechanic?.full_name || 'mechanic') + '.');
                    loadAdminDashboard();
                } else if (btn.classList.contains('adm-status-btn')) {
                    const vid = btn.getAttribute('data-visit-id');
                    const st = btn.getAttribute('data-status');
                    const r = await A.api('/api/visits/' + vid + '/status', { method: 'POST', body: { new_status: st } });
                    A.showFlash('success', r.message || 'Status updated.');
                    loadAdminDashboard();
                } else if (btn.classList.contains('adm-appt-checkin')) {
                    const aid = btn.getAttribute('data-appt-id');
                    const r = await A.api('/api/admin/appointments/' + aid + '/checkin', { method: 'POST' });
                    A.showFlash('success', 'Appointment checked in as Token ' + r.visit.token_number + '.');
                    selectedVisitId = Number(r.visit.id);
                    setTab('jobcards', selectedVisitId);
                    loadAdminDashboard();
                } else if (btn.classList.contains('adm-appt-cancel')) {
                    if (!window.confirm('Cancel this appointment?')) return;
                    const aid = btn.getAttribute('data-appt-id');
                    await A.api('/api/appointments/' + aid + '/cancel', { method: 'POST' });
                    A.showFlash('info', 'Appointment cancelled.');
                    loadAdminDashboard();
                } else if (btn.classList.contains('adm-toggle-srv')) {
                    const sid = btn.getAttribute('data-service-id');
                    await A.api('/api/catalog/' + sid + '/toggle', { method: 'POST' });
                    A.showFlash('info', 'Service availability toggled.');
                    loadAdminDashboard();
                }
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });

        panelsContainer.addEventListener('change', async (e) => {
            if (e.target.classList.contains('adm-staff-avail')) {
                const sid = e.target.getAttribute('data-staff-id');
                try {
                    await A.api('/api/admin/staff/' + sid, { method: 'POST', body: { availability: e.target.value } });
                    A.showFlash('success', 'Staff availability updated.');
                    loadAdminDashboard();
                } catch (err) {
                    A.showFlash('error', err.message);
                }
            }
        });

        panelsContainer.addEventListener('submit', async (e) => {
            const form = e.target;
            if (form.closest('#adm-jobcard-host')) return; // handled by shared JC binder
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(form).entries());

            try {
                if (form.id === 'adm-checkin-form') {
                    payload.is_vip = form.querySelector('[name="is_vip"]')?.checked ? 1 : 0;
                    const r = await A.api('/api/admin/checkin', { method: 'POST', body: payload });
                    A.showFlash('success', 'Vehicle checked in! Token ' + r.visit.token_number + ' issued.');
                    selectedVisitId = Number(r.visit.id);
                    activeTab = 'jobcards';
                    loadAdminDashboard();
                } else if (form.classList.contains('adm-query-reply-form')) {
                    const qid = form.getAttribute('data-query-id');
                    await A.api('/api/queries/' + qid + '/reply', { method: 'POST', body: payload });
                    A.showFlash('success', 'Reply sent to customer.');
                    loadAdminDashboard();
                } else if (form.id === 'adm-priority-form') {
                    const vid = form.getAttribute('data-visit-id');
                    await A.api('/api/visits/' + vid + '/priority', { method: 'POST', body: payload });
                    A.showFlash('success', 'Priority updated.');
                    loadAdminDashboard();
                } else if (form.id === 'adm-add-part-form') {
                    await A.api('/api/inventory', { method: 'POST', body: payload });
                    A.showFlash('success', 'Part added to inventory.');
                    loadAdminDashboard();
                } else if (form.classList.contains('adm-restock-form')) {
                    const pid = form.getAttribute('data-part-id');
                    await A.api('/api/inventory/' + pid + '/restock', { method: 'POST', body: payload });
                    A.showFlash('success', 'Inventory updated.');
                    loadAdminDashboard();
                } else if (form.id === 'adm-add-service-form') {
                    await A.api('/api/catalog', { method: 'POST', body: payload });
                    A.showFlash('success', 'Service added to catalog.');
                    loadAdminDashboard();
                } else if (form.id === 'adm-gen-inv-form') {
                    await A.api('/api/invoices/generate', { method: 'POST', body: payload });
                    A.showFlash('success', 'GST Invoice generated.');
                    loadAdminDashboard();
                } else if (form.classList.contains('adm-pay-form')) {
                    const iid = form.getAttribute('data-invoice-id');
                    await A.api('/api/invoices/' + iid + '/payment', { method: 'POST', body: payload });
                    A.showFlash('success', 'Payment recorded.');
                    loadAdminDashboard();
                } else if (form.id === 'adm-settings-form') {
                    await A.api('/api/settings', { method: 'POST', body: payload });
                    A.showFlash('success', 'Station & gateway settings saved.');
                    loadAdminDashboard();
                }
            } catch (err) {
                A.showFlash('error', err.message);
            }
        });
    }

    A.hydrateSessionNav().then(() => {
        setTab(activeTab);
        loadAdminDashboard();
    });
})();
