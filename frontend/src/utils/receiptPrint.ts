import { Sale } from '../services/sales.service';
import { formatCurrency } from './currency';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function money(val: string | number | undefined, currency?: string | null): string {
  return formatCurrency(val, currency);
}

/**
 * Opens a clean print/PDF-ready receipt view using the browser's print dialog
 * ("Save as PDF" produces a crisp downloadable PDF without extra libraries).
 */
export function printSaleReceipt(sale: Sale): boolean {
  const win = window.open('', '_blank', 'width=420,height=720');
  if (!win) return false;

  const itemsRows = (sale.items ?? [])
    .map(
      (item) => `
        <tr>
          <td class="item-col">
            <div class="item-name">${escapeHtml(item.productNameSnapshot)}</div>
            <div class="item-sku">${escapeHtml(item.skuSnapshot)}</div>
          </td>
          <td class="num">${escapeHtml(parseFloat(item.quantity).toFixed(0))}</td>
          <td class="num">${escapeHtml(money(item.unitPriceSnapshot, sale.currency))}</td>
          <td class="num">${escapeHtml(parseFloat(item.discountPct).toFixed(0))}%</td>
          <td class="num strong">${escapeHtml(money(item.lineTotal, sale.currency))}</td>
        </tr>`,
    )
    .join('');

  const paymentRows = (sale.payments ?? [])
    .map(
      (p) => `
        <div class="row">
          <span>${escapeHtml(p.method.replace(/_/g, ' '))}${p.reference ? ` (${escapeHtml(p.reference)})` : ''}</span>
          <span>${escapeHtml(money(p.amount, p.currency ?? sale.currency))}</span>
        </div>`,
    )
    .join('');

  const paidTotal = (sale.payments ?? []).reduce((s, p) => s + parseFloat(p.amount), 0);
  const saleTotal = parseFloat(sale.total);
  const change = Math.max(0, paidTotal - saleTotal);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Receipt ${escapeHtml(sale.receiptNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 20px;
      background: #f8fafc;
    }
    .receipt {
      max-width: 380px;
      margin: 0 auto;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 20px;
    }
    .center { text-align: center; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: 0.5px; }
    .brand span { color: #2563eb; }
    .muted { color: #64748b; font-size: 11px; }
    .divider { border-top: 1px dashed #cbd5e1; margin: 12px 0; }
    .meta { font-size: 12px; line-height: 1.5; }
    .row { display: flex; justify-content: space-between; font-size: 12px; margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 11px; }
    th {
      text-align: left;
      border-bottom: 1px solid #cbd5e1;
      padding: 5px 2px;
      font-size: 10px;
      text-transform: uppercase;
      color: #475569;
    }
    td { padding: 6px 2px; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .strong { font-weight: 700; }
    .item-name { font-weight: 600; color: #0f172a; }
    .item-sku { font-family: monospace; font-size: 10px; color: #64748b; }
    .total-row { font-size: 15px; font-weight: 800; color: #1d4ed8; margin-top: 6px; }
    .actions { text-align: center; margin-top: 16px; }
    .btn {
      background: #2563eb;
      color: #fff;
      border: none;
      border-radius: 6px;
      padding: 8px 16px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .receipt { border: none; max-width: 100%; padding: 8px; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="brand">EI<span>MS</span></div>
      <div class="muted">Electronics Retail Receipt</div>
    </div>
    <div class="divider"></div>
    <div class="meta">
      <div class="row"><span>Receipt #</span><span class="strong">${escapeHtml(sale.receiptNumber)}</span></div>
      <div class="row"><span>Date</span><span>${escapeHtml(new Date(sale.completedAt).toLocaleString())}</span></div>
      <div class="row"><span>Branch</span><span>${escapeHtml(sale.branch?.name ?? '—')}</span></div>
      <div class="row"><span>Cashier</span><span>${escapeHtml(`${sale.cashier.firstName} ${sale.cashier.lastName}`)}</span></div>
      <div class="row"><span>Customer</span><span>${escapeHtml(sale.customer?.name ?? 'Walk-in Customer')}</span></div>
      <div class="row"><span>Status</span><span>${escapeHtml(sale.status)}</span></div>
    </div>
    <div class="divider"></div>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="num">Qty</th>
          <th class="num">Price</th>
          <th class="num">Disc</th>
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>${itemsRows}</tbody>
    </table>
    <div class="divider"></div>
    <div class="row"><span>Subtotal</span><span>${escapeHtml(money(sale.subtotal, sale.currency))}</span></div>
    <div class="row"><span>Discount</span><span>−${escapeHtml(money(sale.discountTotal, sale.currency))}</span></div>
    <div class="row total-row"><span>Total</span><span>${escapeHtml(money(sale.total, sale.currency))}</span></div>
    <div class="divider"></div>
    <div class="muted" style="margin-bottom:4px;font-weight:600;text-transform:uppercase;">Payments</div>
    ${paymentRows}
    ${change > 0 ? `<div class="row strong" style="margin-top:4px;"><span>Change</span><span>${escapeHtml(money(change, sale.currency))}</span></div>` : ''}
    <div class="divider"></div>
    <div class="center muted">Thank you for your business.</div>
    <div class="actions">
      <button id="eims-print-btn" type="button" class="btn">Print / Save PDF</button>
    </div>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  // Attach click listener from opener so no inline JS is needed under CSP script-src 'self'
  const printBtn = win.document.getElementById('eims-print-btn');
  if (printBtn) {
    printBtn.addEventListener('click', () => {
      win.print();
    });
  }
  win.focus();
  return true;
}
