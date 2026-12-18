/**
 * Printable 18% GST Tax Invoice Renderer (invoice.html)
 */

(function () {
    'use strict';
    const A = window.AutoPulse;
    if (!A) return;

    const invId = new URLSearchParams(window.location.search).get('id');
    const hostEl = document.getElementById('invoice-sheet');

    async function loadInvoice() {
        if (!invId) {
            if (hostEl) hostEl.innerHTML = '<div class="alert alert-error">Missing invoice ID.</div>';
            return;
        }
        try {
            const auth = await A.hydrateSessionNav();
            const backEl = document.getElementById('btn-inv-back');
            if (backEl && auth.user) {
                backEl.href = auth.user.role === 'admin' ? 'admin.html?tab=billing' : (auth.user.role === 'mechanic' ? 'mechanic.html' : 'portal.html');
            }

            const data = await A.api('/api/invoices/' + encodeURIComponent(invId));
            const inv = data.invoice;
            const s = data.settings;
            const c = data.customer;
            const v = data.vehicle;
            const vis = data.visit;
            const srv = data.service;
            const parts = data.parts || [];
            const halfGst = (Number(inv.gst_rate) / 2).toFixed(1);
            const balanceDue = Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount));
            const payBadgeCls = inv.payment_status === 'paid' ? 'badge-success' : (inv.payment_status === 'partial' ? 'badge-warning' : 'badge-danger');

            document.title = 'Tax Invoice ' + inv.invoice_number + ' — ' + s.station_name;

            let rowsHtml = '<tr><td>1</td><td><strong>' + A.esc(srv.name) + '</strong><div class="text-xs text-muted">Service Category: ' + A.esc(vis.queue_category) + ' (Labor Charge)</div></td><td>1</td><td>' + A.esc(A.formatInr(inv.labor_amount)) + '</td><td style="text-align:right;"><strong>' + A.esc(A.formatInr(inv.labor_amount)) + '</strong></td></tr>';
            parts.forEach((p, idx) => {
                rowsHtml += '<tr><td>' + (idx + 2) + '</td><td>' + A.esc(p.part_name) + ' <span class="text-xs text-muted">(Spare Part)</span></td><td>' + Number(p.qty) + '</td><td>' + A.esc(A.formatInr(p.unit_price)) + '</td><td style="text-align:right;"><strong>' + A.esc(A.formatInr(p.total_price)) + '</strong></td></tr>';
            });

            hostEl.innerHTML =
                '<div class="flex-between" style="border-bottom:2px solid var(--slate-900);padding-bottom:14px;margin-bottom:16px;">' +
                '  <div>' +
                '    <h1 style="margin:0;font-size:1.45rem;">' + A.esc(s.station_name) + '</h1>' +
                '    <div class="text-sm text-muted">' + A.esc(s.station_address) + '</div>' +
                '    <div class="text-sm text-muted">Phone: ' + A.esc(s.station_phone) + ' • Email: ' + A.esc(s.station_email) + '</div>' +
                '    <div class="text-sm"><strong>GSTIN:</strong> <span class="font-mono">' + A.esc(s.station_gstin) + '</span></div>' +
                '  </div>' +
                '  <div style="text-align:right;">' +
                '    <span class="badge badge-neutral" style="font-size:0.85rem;">TAX INVOICE</span>' +
                '    <h2 class="font-mono" style="margin:6px 0 2px;font-size:1.25rem;">' + A.esc(inv.invoice_number) + '</h2>' +
                '    <div class="text-xs text-muted">Issued: ' + A.esc(A.formatDt(inv.issued_at)) + '</div>' +
                '    <div class="text-xs text-muted">Token: <strong>' + A.esc(vis.token_number) + '</strong></div>' +
                '  </div>' +
                '</div>' +
                '<div class="grid grid-2 mb-3" style="background:var(--slate-100);padding:12px;border-radius:var(--radius-sm);">' +
                '  <div class="text-sm">' +
                '    <div class="text-xs text-muted" style="text-transform:uppercase;font-weight:700;">Billed To</div>' +
                '    <strong>' + A.esc(c.full_name) + '</strong>' +
                '    <div>Phone: ' + A.esc(c.phone) + '</div>' +
                (c.email ? '    <div>Email: ' + A.esc(c.email) + '</div>' : '') +
                (c.address ? '    <div>' + A.esc(c.address) + '</div>' : '') +
                '  </div>' +
                '  <div class="text-sm">' +
                '    <div class="text-xs text-muted" style="text-transform:uppercase;font-weight:700;">Vehicle &amp; Service Details</div>' +
                '    <div><strong>Plate:</strong> <span class="font-mono">' + A.esc(v.plate_number) + '</span></div>' +
                '    <div><strong>Vehicle:</strong> ' + A.esc(v.make_model) + ' (' + A.esc(v.vehicle_type) + ')</div>' +
                (Number(v.odometer_km) > 0 ? '    <div><strong>Odometer:</strong> ' + Number(v.odometer_km).toLocaleString('en-IN') + ' km</div>' : '') +
                '    <div><strong>Technician:</strong> ' + A.esc(data.mechanic_name) + '</div>' +
                '  </div>' +
                '</div>' +
                '<div class="table-wrap mb-3"><table><thead><tr><th>#</th><th>Description (Labor / Spare Parts)</th><th>Qty</th><th>Rate</th><th style="text-align:right;">Amount</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
                '<div class="grid grid-2" style="align-items:start;">' +
                '  <div class="text-sm" style="padding:12px;border:1px solid var(--slate-200);border-radius:var(--radius-sm);">' +
                '    <div><strong>Payment Status:</strong> <span class="badge ' + payBadgeCls + '">' + A.esc(inv.payment_status.toUpperCase()) + '</span></div>' +
                '    <div class="mt-1"><strong>Method:</strong> ' + A.esc(inv.payment_method) + '</div>' +
                (inv.payment_ref ? '    <div><strong>Reference:</strong> <span class="font-mono">' + A.esc(inv.payment_ref) + '</span></div>' : '') +
                (inv.paid_at ? '    <div><strong>Paid On:</strong> ' + A.esc(A.formatDt(inv.paid_at)) + '</div>' : '') +
                '  </div>' +
                '  <div style="padding:12px;background:var(--slate-100);border-radius:var(--radius-sm);">' +
                '    <div class="flex-between text-sm mb-1"><span>Labor + Parts Gross</span><span>' + A.esc(A.formatInr(Number(inv.labor_amount) + Number(inv.parts_amount))) + '</span></div>' +
                (Number(inv.discount_amount) > 0 ? '    <div class="flex-between text-sm mb-1"><span>Discount</span><span>-' + A.esc(A.formatInr(inv.discount_amount)) + '</span></div>' : '') +
                '    <div class="flex-between text-sm mb-1"><span>Taxable Value</span><span>' + A.esc(A.formatInr(inv.taxable_amount)) + '</span></div>' +
                '    <div class="flex-between text-sm mb-1"><span>CGST (' + halfGst + '%)</span><span>' + A.esc(A.formatInr(inv.cgst_amount)) + '</span></div>' +
                '    <div class="flex-between text-sm mb-1"><span>SGST (' + halfGst + '%)</span><span>' + A.esc(A.formatInr(inv.sgst_amount)) + '</span></div>' +
                '    <hr style="border:none;border-top:1px solid #cbd5e1;margin:8px 0;">' +
                '    <div class="flex-between" style="font-size:1.15rem;font-weight:800;"><span>Grand Total</span><span>' + A.esc(A.formatInr(inv.total_amount)) + '</span></div>' +
                '    <div class="flex-between text-sm mt-1"><span>Amount Paid</span><span>' + A.esc(A.formatInr(inv.paid_amount)) + '</span></div>' +
                '    <div class="flex-between text-sm"><strong>Balance Due</strong><strong>' + A.esc(A.formatInr(balanceDue)) + '</strong></div>' +
                '  </div>' +
                '</div>' +
                '<p class="text-xs text-muted mt-3" style="text-align:center;margin-bottom:0;">This is a computer-generated GST tax invoice from ' + A.esc(s.station_name) + '. Thank you for choosing us!</p>';
        } catch (err) {
            hostEl.innerHTML = '<div class="alert alert-warning"><span>' + A.esc(err.message) + '</span> <a href="login.html" class="btn btn-dark btn-sm">Sign In</a></div>';
        }
    }

    loadInvoice();
})();
