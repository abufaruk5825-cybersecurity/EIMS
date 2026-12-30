import { describe, expect, it, vi, afterEach } from 'vitest';
import { printSaleReceipt } from './receiptPrint';
import type { Sale } from '../services/sales.service';

describe('printSaleReceipt (AUD-03 CSP compliance & XSS escaping)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes escaped HTML without inline onclick handlers and wires click listener to win.print()', () => {
    let writtenHtml = '';
    const listeners: Record<string, () => void> = {};
    const printBtn = {
      addEventListener: vi.fn((event: string, cb: () => void) => {
        listeners[event] = cb;
      }),
    };
    const fakeWin = {
      document: {
        open: vi.fn(),
        write: vi.fn((html: string) => {
          writtenHtml = html;
        }),
        close: vi.fn(),
        getElementById: vi.fn((id: string) => (id === 'eims-print-btn' ? printBtn : null)),
      },
      print: vi.fn(),
      focus: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(fakeWin as unknown as Window);

    const sale = {
      id: 's-1',
      receiptNumber: 'RET-000001',
      status: 'COMPLETED',
      currency: 'ETB',
      subtotal: '1000.00',
      discountTotal: '0.00',
      total: '1000.00',
      completedAt: '2026-12-30T10:00:00.000Z',
      branch: { id: 'b-1', name: 'Main <script>alert(1)</script>' },
      cashier: { id: 'u-1', firstName: 'A', lastName: 'B' },
      customer: { id: 'c-1', name: 'Walk-in' },
      items: [
        {
          id: 'i-1',
          productNameSnapshot: '<b>Phone</b>',
          skuSnapshot: 'SKU-1',
          quantity: '1',
          unitPriceSnapshot: '1000.00',
          discountPct: '0',
          lineTotal: '1000.00',
        },
      ],
      payments: [{ id: 'p-1', method: 'CASH', amount: '1000.00', currency: 'ETB', reference: null }],
    } as unknown as Sale;

    expect(printSaleReceipt(sale)).toBe(true);
    expect(writtenHtml).not.toMatch(/onclick=/i);
    expect(writtenHtml).not.toContain('<script>alert(1)</script>');
    expect(writtenHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(printBtn.addEventListener).toHaveBeenCalledWith('click', expect.any(Function));
    listeners.click();
    expect(fakeWin.print).toHaveBeenCalledTimes(1);
    expect(fakeWin.focus).toHaveBeenCalledTimes(1);
  });
});
