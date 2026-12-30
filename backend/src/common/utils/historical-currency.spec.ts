import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { createHmac } from 'crypto';
import { ReportsService } from '../../modules/reports/reports.service';
import { SalesService } from '../../modules/sales/sales.service';
import { WholesaleService } from '../../modules/wholesale/wholesale.service';
import { RepairService } from '../../modules/repair/repair.service';
import { StoreOrdersService } from '../../modules/storefront/store-orders.service';
import { UserPayload } from '../types/user-payload.type';

const staff: UserPayload = {
  sub: 'u-1',
  email: 'staff@eims.local',
  firstName: 'Staff',
  lastName: 'User',
  roles: ['BRANCH_MANAGER'],
  permissions: ['*'],
  assignedBranchIds: ['br-1'],
  isGlobalScope: true,
};

describe('Historical Transaction Currency Preservation & Completeness', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('SaleReturn inherits original Sale currency (incl. NULL legacy)', () => {
    it('preserves USD currency from original sale without converting', async () => {
      const createReturn = jest.fn().mockResolvedValue({ id: 'ret-1', currency: 'USD' });
      const tx = {
        saleReturn: {
          create: createReturn,
          update: jest.fn().mockResolvedValue({}),
        },
        saleReturnItem: { create: jest.fn().mockResolvedValue({}) },
        stockMovement: { create: jest.fn().mockResolvedValue({}) },
        stockBalance: {
          findUnique: jest.fn().mockResolvedValue({ onHandQty: '10', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0' }),
          upsert: jest.fn().mockResolvedValue({}),
        },
        $executeRaw: jest.fn().mockResolvedValue(1),
      };
      const prisma = {
        sale: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'sale-usd',
            currency: 'USD',
            status: 'COMPLETED',
            items: [{ variantId: 'v-1', quantity: '2', unitPriceSnapshot: '150.00', discountPct: '0' }],
          }),
        },
        stockMovement: { findFirst: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }) },
        saleReturn: { findMany: jest.fn().mockResolvedValue([]) },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await svc.createReturn(
        { saleId: 'sale-usd', reason: 'Defective', items: [{ variantId: 'v-1', quantity: '1', condition: 'RESALEABLE' }] },
        staff,
      );
      expect(createReturn).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currency: 'USD' }),
        }),
      );
    });

    it('keeps legacy NULL-currency sale return unclassified (never assumes ETB or USD)', async () => {
      const createReturn = jest.fn().mockResolvedValue({ id: 'ret-legacy' });
      const tx = {
        saleReturn: {
          create: createReturn,
          update: jest.fn().mockResolvedValue({}),
        },
        saleReturnItem: { create: jest.fn().mockResolvedValue({}) },
        stockMovement: { create: jest.fn().mockResolvedValue({}) },
        $executeRaw: jest.fn().mockResolvedValue(1),
      };
      const prisma = {
        sale: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'sale-legacy',
            currency: null,
            status: 'COMPLETED',
            items: [{ variantId: 'v-1', quantity: '1', unitPriceSnapshot: '250.00', discountPct: '0' }],
          }),
        },
        stockMovement: { findFirst: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }) },
        saleReturn: { findMany: jest.fn().mockResolvedValue([]) },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await svc.createReturn(
        { saleId: 'sale-legacy', reason: 'Legacy return', items: [{ variantId: 'v-1', quantity: '1', condition: 'RESALEABLE' }] },
        staff,
      );
      const passedData = createReturn.mock.calls[0][0].data;
      expect(passedData.currency).toBeUndefined();
    });
  });

  describe('Wholesale CreditNote inherits invoice currency & respects creditCurrency', () => {
    it('copies original invoice currency onto credit note', async () => {
      const createCn = jest.fn().mockResolvedValue({ id: 'cn-1', creditNoteRef: 'CN-1', currency: 'USD' });
      const tx = {
        setting: { findUnique: jest.fn().mockResolvedValue({ key: 'seq_wholesale_inv', value: '0' }) },
        $queryRaw: jest.fn().mockResolvedValue([{ id: 'seq-1', value: '1' }]),
        $executeRaw: jest.fn().mockResolvedValue(1),
        creditNote: { create: createCn },
        creditNoteItem: { createMany: jest.fn().mockResolvedValue({}) },
      };
      const prisma = {
        wholesaleInvoice: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inv-usd',
            currency: 'USD',
            items: [{ variantId: 'v-1', productNameSnapshot: 'Laptop', unitPriceSnapshot: '900.00' }],
          }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new WholesaleService(prisma as never, { log: jest.fn() } as never);
      await svc.issueCreditNote(
        'inv-usd',
        { reason: 'Damaged unit', items: [{ variantId: 'v-1', quantity: '1' }] },
        staff,
      );
      expect(createCn).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currency: 'USD', amount: '900.0000' }),
        }),
      );
    });

    it('rejects mismatched payment currency on a wholesale invoice', async () => {
      const prisma = {
        wholesaleInvoice: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'inv-etb',
            currency: 'ETB',
            status: 'ISSUED',
            total: '10000.00',
            paidAmount: '0.00',
          }),
        },
      };
      const svc = new WholesaleService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.recordPayment('inv-etb', { method: 'BANK_TRANSFER', amount: '5000', currency: 'USD' }, staff),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Repair invoicing blocks cross-currency part cost mixing', () => {
    it('rejects auto-invoice when consumed part unitCostCurrency differs from job currency', async () => {
      const prisma = {
        repairJob: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'job-1',
            currency: 'ETB',
            status: 'READY_FOR_COLLECTION',
            labourCharge: '1500.00',
            invoices: [],
            parts: [
              {
                variantId: 'part-usd',
                movementType: 'CONSUMPTION',
                quantity: '1',
                unitCostSnapshot: '45.00',
                unitCostCurrency: 'USD',
              },
            ],
          }),
        },
      };
      const svc = new RepairService(prisma as never, { log: jest.fn() } as never);
      await expect(svc.createInvoice('job-1', {}, staff)).rejects.toThrow(BadRequestException);
    });
  });

  describe('Wholesale, Repair & Inventory Reports strictly separate currencies', () => {
    it('wholesaleReport returns separate ETB, USD, and UNSPECIFIED buckets', async () => {
      const invoices = [
        {
          id: 'w1',
          currency: 'ETB',
          total: '10000.00',
          paidAmount: '4000.00',
          creditNotes: [{ amount: '1000.00', currency: 'ETB' }],
          order: { currency: 'ETB', orderRef: 'ORD-1', customer: { id: 'c1', name: 'A' }, branch: { name: 'Main' } },
          items: [],
          payments: [],
        },
        {
          id: 'w2',
          currency: 'USD',
          total: '500.00',
          paidAmount: '200.00',
          creditNotes: [{ amount: '50.00', currency: 'USD' }],
          order: { currency: 'USD', orderRef: 'ORD-2', customer: { id: 'c2', name: 'B' }, branch: { name: 'Main' } },
          items: [],
          payments: [],
        },
        {
          id: 'w3',
          currency: null,
          total: '300.00',
          paidAmount: '0.00',
          creditNotes: [],
          order: { currency: null, orderRef: 'ORD-3', customer: { id: 'c3', name: 'Legacy' }, branch: { name: 'Main' } },
          items: [],
          payments: [],
        },
      ];
      const prisma = {
        wholesaleInvoice: {
          count: jest.fn().mockResolvedValue(3),
          findMany: jest.fn().mockResolvedValue(invoices),
        },
        $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      };
      const rpt = await new ReportsService(prisma as never).wholesaleReport({ page: 1, limit: 50 });
      expect(rpt.summary.mixedCurrencies).toBe(true);
      expect(rpt.summary.invoicedByCurrency).toEqual({
        ETB: '10000.0000',
        USD: '500.0000',
        UNSPECIFIED: '300.0000',
      });
      expect(rpt.summary.paidByCurrency).toEqual({
        ETB: '4000.0000',
        USD: '200.0000',
        UNSPECIFIED: '0.0000',
      });
      expect(rpt.summary.outstandingByCurrency).toEqual({
        ETB: '6000.0000',
        USD: '300.0000',
        UNSPECIFIED: '300.0000',
      });
      expect(rpt.summary.creditNotesByCurrency).toEqual({
        ETB: '1000.0000',
        USD: '50.0000',
      });
    });

    it('repairReport separates invoiced, paid, outstanding, labour, and parts cost by currency', async () => {
      const jobs = [
        {
          id: 'j1',
          jobNumber: 'RPR-1',
          currency: 'ETB',
          status: 'COLLECTED',
          deviceBrand: 'Samsung',
          deviceModel: 'A55',
          intakeAt: new Date(),
          completedAt: new Date(),
          customer: { id: 'c1', name: 'C1' },
          technician: null,
          branch: { name: 'Main' },
          labourCharge: '2000.00',
          parts: [{ quantity: '1', unitCostSnapshot: '50.00', unitCostCurrency: 'USD' }],
          invoices: [{ id: 'ri1', invoiceNumber: 'RPI-1', currency: 'ETB', status: 'PARTIALLY_PAID', partsTotal: '0', labourCharge: '2000', total: '2000.00', paidAmount: '500.00' }],
        },
        {
          id: 'j2',
          jobNumber: 'RPR-2',
          currency: 'USD',
          status: 'COLLECTED',
          deviceBrand: 'Apple',
          deviceModel: 'iPhone',
          intakeAt: new Date(),
          completedAt: new Date(),
          customer: { id: 'c2', name: 'C2' },
          technician: null,
          branch: { name: 'Main' },
          labourCharge: '80.00',
          parts: [{ quantity: '2', unitCostSnapshot: '20.00', unitCostCurrency: 'USD' }],
          invoices: [{ id: 'ri2', invoiceNumber: 'RPI-2', currency: 'USD', status: 'PAID', partsTotal: '40', labourCharge: '80', total: '120.00', paidAmount: '120.00' }],
        },
      ];
      const prisma = {
        repairJob: {
          count: jest.fn().mockResolvedValue(2),
          findMany: jest.fn().mockResolvedValue(jobs),
        },
        $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      };
      const rpt = await new ReportsService(prisma as never).repairReport({ page: 1, limit: 50 });
      expect(rpt.summary.mixedCurrencies).toBe(true);
      expect(rpt.summary.invoicedByCurrency).toEqual({ ETB: '2000.0000', USD: '120.0000' });
      expect(rpt.summary.paidByCurrency).toEqual({ ETB: '500.0000', USD: '120.0000' });
      expect(rpt.summary.outstandingByCurrency).toEqual({ ETB: '1500.0000', USD: '0.0000' });
      expect(rpt.summary.labourByCurrency).toEqual({ ETB: '2000.0000', USD: '80.0000' });
      expect(rpt.summary.partsCostByCurrency).toEqual({ USD: '90.0000' });
    });

    it('inventoryValuationReport separates cost and retail valuations by currency', async () => {
      const balances = [
        {
          variantId: 'v1',
          onHandQty: '2',
          reservedQty: '0',
          repairResvQty: '0',
          onlineResvQty: '0',
          variant: {
            id: 'v1',
            sku: 'ETB-1',
            costPrice: '1000',
            costCurrency: 'ETB',
            priceCurrency: 'ETB',
            retailPrice: '1500',
            wholesalePrice: '1300',
            reorderPoint: 1,
            attributes: {},
            product: { name: 'Item 1', category: { name: 'C' }, brand: { name: 'B' } },
          },
          warehouse: { name: 'Main', branch: { name: 'HQ' } },
        },
        {
          variantId: 'v2',
          onHandQty: '3',
          reservedQty: '0',
          repairResvQty: '0',
          onlineResvQty: '0',
          variant: {
            id: 'v2',
            sku: 'USD-1',
            costPrice: '100',
            costCurrency: 'USD',
            priceCurrency: 'USD',
            retailPrice: '150',
            wholesalePrice: '130',
            reorderPoint: 1,
            attributes: {},
            product: { name: 'Item 2', category: { name: 'C' }, brand: { name: 'B' } },
          },
          warehouse: { name: 'Main', branch: { name: 'HQ' } },
        },
      ];
      const prisma = {
        stockBalance: {
          count: jest.fn().mockResolvedValue(2),
          findMany: jest.fn().mockResolvedValue(balances),
        },
        $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      };
      const rpt = await new ReportsService(prisma as never).inventoryValuationReport({ page: 1, limit: 50 });
      expect(rpt.summary.mixedCurrencies).toBe(true);
      expect(rpt.summary.costValuationByCurrency).toEqual({ ETB: '2000.0000', USD: '300.0000' });
      expect(rpt.summary.retailValuationByCurrency).toEqual({ ETB: '3000.0000', USD: '450.0000' });
    });
  });

  describe('Chapa webhook enforces EXACT normalized ETB amount and matching tx_ref', () => {
    const configMap: Record<string, string> = {
      'app.nodeEnv': 'test',
      'app.onlineStore.chapaSecretKey': 'chapa-secret-test',
      'app.onlineStore.chapaWebhookSecret': 'chapa-webhook-test',
      'app.onlineStore.chapaBaseUrl': 'https://api.chapa.co/v1',
    };
    const config = { get: jest.fn((k: string) => configMap[k]) } as unknown as ConfigService;

    const runWebhookWithVerifyData = async (verifyData: Record<string, unknown>) => {
      const payload = { tx_ref: 'ONL-1-REF', id: 'evt-1' };
      const raw = JSON.stringify(payload);
      const sig = createHmac('sha256', 'chapa-webhook-test').update(raw).digest('hex');

      const tx = {
        onlinePayment: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        onlineOrder: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          update: jest.fn().mockResolvedValue({}),
        },
        onlineOrderStatusHistory: { create: jest.fn().mockResolvedValue({}) },
      };
      const prisma = {
        onlinePayment: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'pay-1',
            orderId: 'ord-1',
            providerTxRef: 'ONL-1-REF',
            providerEventId: null,
            status: 'UNPAID',
            amount: new Decimal('1500.0000'),
            currency: 'ETB',
            order: { status: 'PENDING_PAYMENT' },
          }),
          updateMany: tx.onlinePayment.updateMany,
        },
        onlineOrder: tx.onlineOrder,
        onlineOrderStatusHistory: tx.onlineOrderStatusHistory,
        $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      };

      jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: 'success', data: verifyData }),
      } as unknown as Response);

      const svc = new StoreOrdersService(prisma as never, config, { log: jest.fn() } as never);
      return { res: svc.handleChapaWebhook(raw, sig, payload), prisma };
    };

    it('rejects overpayment (greater amount than expected)', async () => {
      const { res } = await runWebhookWithVerifyData({
        status: 'success',
        tx_ref: 'ONL-1-REF',
        amount: '1500.01',
        currency: 'ETB',
      });
      await expect(res).rejects.toThrow(BadRequestException);
    });

    it('rejects underpayment', async () => {
      const { res } = await runWebhookWithVerifyData({
        status: 'success',
        tx_ref: 'ONL-1-REF',
        amount: '1499.99',
        currency: 'ETB',
      });
      await expect(res).rejects.toThrow(BadRequestException);
    });

    it('rejects mismatched provider tx_ref', async () => {
      const { res } = await runWebhookWithVerifyData({
        status: 'success',
        tx_ref: 'OTHER-TX-REF',
        amount: '1500.00',
        currency: 'ETB',
      });
      await expect(res).rejects.toThrow(BadRequestException);
    });

    it('rejects missing provider tx_ref', async () => {
      const { res } = await runWebhookWithVerifyData({
        status: 'success',
        amount: '1500.00',
        currency: 'ETB',
      });
      await expect(res).rejects.toThrow(BadRequestException);
    });

    it('rejects non-ETB verified currency', async () => {
      const { res } = await runWebhookWithVerifyData({
        status: 'success',
        tx_ref: 'ONL-1-REF',
        amount: '1500.00',
        currency: 'USD',
      });
      await expect(res).rejects.toThrow(BadRequestException);
    });

    it('accepts exact normalized ETB amount with matching tx_ref', async () => {
      const { res, prisma } = await runWebhookWithVerifyData({
        status: 'success',
        tx_ref: 'ONL-1-REF',
        amount: 1500,
        currency: 'ETB',
      });
      await expect(res).resolves.toEqual({ ok: true, status: 'PAID' });
      expect(prisma.onlinePayment.updateMany).toHaveBeenCalledTimes(1);
    });
  });
});
