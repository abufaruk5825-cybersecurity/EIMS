import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ReportsService } from '../../modules/reports/reports.service';
import { SalesService } from '../../modules/sales/sales.service';
import { WholesaleService } from '../../modules/wholesale/wholesale.service';
import { PurchasingService } from '../../modules/purchasing/purchasing.service';
import { StoreOrdersService } from '../../modules/storefront/store-orders.service';
import { UserPayload } from '../types/user-payload.type';

const actor: UserPayload = {
  sub: 'u-admin',
  email: 'admin@eims.local',
  firstName: 'Admin',
  lastName: 'User',
  roles: ['BRANCH_MANAGER'],
  permissions: ['sales:create', 'purchasing:create', 'purchasing:receive'],
  assignedBranchIds: ['b-1'],
  isGlobalScope: true,
};

describe('Multi-Currency Accounting Completeness Suite', () => {
  describe('Five refactored reports strictly separate currencies & handle NULL', () => {
    it('purchaseReport separates ETB, USD, and UNSPECIFIED and nulls scalars when mixed', async () => {
      const pos = [
        {
          id: 'po-etb',
          poNumber: 'PO-1',
          currency: 'ETB',
          status: 'RECEIVED',
          createdAt: new Date(),
          expectedDate: null,
          supplier: { id: 's1', name: 'Local' },
          branch: { name: 'Main' },
          items: [{ orderedQty: '10', agreedCost: '500.00' }],
          receipts: [{ receiptDate: new Date(), items: [{ acceptedQty: '10', unitCost: '500.00', costCurrency: null }] }],
        },
        {
          id: 'po-usd',
          poNumber: 'PO-2',
          currency: 'USD',
          status: 'APPROVED',
          createdAt: new Date(),
          expectedDate: null,
          supplier: { id: 's2', name: 'Import' },
          branch: { name: 'Main' },
          items: [{ orderedQty: '2', agreedCost: '300.00' }],
          receipts: [],
        },
        {
          id: 'po-null',
          poNumber: 'PO-3',
          currency: null,
          status: 'DRAFT',
          createdAt: new Date(),
          expectedDate: null,
          supplier: { id: 's3', name: 'Legacy' },
          branch: { name: 'Main' },
          items: [{ orderedQty: '1', agreedCost: '150.00' }],
          receipts: [],
        },
      ];
      const prisma = {
        purchaseOrder: { count: jest.fn(), findMany: jest.fn() },
        $transaction: jest.fn().mockResolvedValue([3, pos]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.purchaseReport({});

      expect(res.summary.mixedCurrencies).toBe(true);
      expect(res.summary.committedByCurrency).toEqual({
        ETB: '5000.0000',
        USD: '600.0000',
        UNSPECIFIED: '150.0000',
      });
      // Receipt item with null costCurrency safely inherited PO currency (ETB)
      expect(res.summary.receivedByCurrency).toEqual({ ETB: '5000.0000' });
      expect(res.summary.totalCommitted).toBeNull();
      expect(res.summary.totalReceived).toBeNull();
    });

    it('customerReport separates retail revenue and wholesale outstanding per currency', async () => {
      const prisma = {
        customer: { count: jest.fn(), findMany: jest.fn() },
        sale: {
          findMany: jest.fn().mockResolvedValue([
            { total: '3000.00', currency: 'ETB' },
            { total: '200.00', currency: 'USD' },
            { total: '50.00', currency: null },
          ]),
        },
        wholesaleInvoice: {
          findMany: jest.fn().mockResolvedValue([
            { total: '10000.00', paidAmount: '4000.00', currency: 'ETB', order: { currency: 'ETB' } },
            { total: '1000.00', paidAmount: '250.00', currency: 'USD', order: { currency: 'USD' } },
          ]),
        },
        $transaction: jest.fn().mockResolvedValue([
          1,
          [
            {
              id: 'c-1',
              name: 'Dual Corp',
              type: 'BOTH',
              phone: null,
              email: null,
              priceTier: 'WHOLESALE',
              creditLimit: '0',
              creditCurrency: null,
              creditLimits: [
                { currency: 'ETB', creditLimit: '50000.0000', paymentTermDays: 30 },
                { currency: 'USD', creditLimit: '2000.0000', paymentTermDays: 15 },
              ],
              _count: { sales: 3, salesOrders: 2, repairJobs: 0 },
            },
          ],
        ]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.customerReport({});
      const row = res.data[0];

      expect(row.mixedCurrencies).toBe(true);
      expect(row.retailRevenueByCurrency).toEqual({
        ETB: '3000.0000',
        USD: '200.0000',
        UNSPECIFIED: '50.0000',
      });
      expect(row.wholesaleOutstandingByCurrency).toEqual({
        ETB: '6000.0000',
        USD: '750.0000',
      });
      expect(row.totalRetailRevenue).toBeNull();
      expect(row.wholesaleOutstanding).toBeNull();
      expect(row.creditLimits).toHaveLength(2);
    });

    it('supplierReport separates payables by currency and nulls mixed scalars', async () => {
      const prisma = {
        supplier: { count: jest.fn(), findMany: jest.fn() },
        supplierInvoice: {
          findMany: jest.fn().mockResolvedValue([
            { amount: '20000.00', paidAmount: '5000.00', currency: 'ETB' },
            { amount: '800.00', paidAmount: '300.00', currency: 'USD' },
          ]),
        },
        $transaction: jest.fn().mockResolvedValue([
          1,
          [{ id: 's-1', name: 'Global Tech', phone: null, email: null, paymentTermDays: 30, _count: { purchaseOrders: 2, supplierInvoices: 2 } }],
        ]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.supplierReport({});

      expect(res.summary.mixedCurrencies).toBe(true);
      expect(res.summary.outstandingPayablesByCurrency).toEqual({
        ETB: '15000.0000',
        USD: '500.0000',
      });
      expect(res.summary.totalOutstandingPayables).toBeNull();
      expect(res.data[0].outstandingPayables).toBeNull();
    });

    it('profitabilityReport uses historical snapshots, blocks cross-currency COGS subtraction, and separates ETB/USD', async () => {
      const prisma = {
        sale: {
          findMany: jest.fn().mockResolvedValue([
            {
              currency: 'ETB',
              total: '10000.00',
              items: [
                // Uses historical unitCostSnapshot (6000) instead of mutated live costPrice (9999)
                { quantity: '1', unitCostSnapshot: '6000.00', costCurrency: 'ETB', variant: { costPrice: '9999.00', costCurrency: 'ETB' } },
                // Cross-currency line: must NOT be subtracted from ETB revenue
                { quantity: '1', unitCostSnapshot: '50.00', costCurrency: 'USD', variant: { costPrice: '50.00', costCurrency: 'USD' } },
              ],
            },
          ]),
        },
        wholesaleInvoice: {
          findMany: jest.fn().mockResolvedValue([
            {
              currency: 'USD',
              total: '1000.00',
              order: { currency: 'USD' },
              items: [
                { quantity: '2', unitCostSnapshot: '300.00', costCurrency: 'USD' },
                { quantity: '1', unitCostSnapshot: null, costCurrency: null }, // legacy line
              ],
            },
          ]),
        },
        repairInvoice: {
          findMany: jest.fn().mockResolvedValue([
            { currency: 'ETB', total: '2000.00', partsTotal: '500.00', labourCharge: '1500.00', repairJob: { currency: 'ETB' } },
          ]),
        },
        repairJobPart: {
          findMany: jest.fn().mockResolvedValue([
            { quantity: '1', unitCostSnapshot: '500.00', unitCostCurrency: 'ETB', repairJob: { currency: 'ETB' } },
          ]),
        },
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.profitabilityReport();

      expect(res.mixedCurrencies).toBe(true);
      expect(res.retail.revenueByCurrency).toEqual({ ETB: '10000.0000' });
      expect(res.retail.cogsByCurrency).toEqual({ ETB: '6000.0000' });
      expect(res.retail.unmatchedCostLines).toBe(1);
      expect(res.wholesale.cogsByCurrency).toEqual({ USD: '600.0000' });
      expect(res.wholesale.missingCostSnapshotLines).toBe(1);
      expect(res.combined.revenueByCurrency).toEqual({ ETB: '12000.0000', USD: '1000.0000' });
      expect(res.combined.cogsByCurrency).toEqual({ ETB: '6500.0000', USD: '600.0000' });
      expect(res.combined.grossMarginByCurrency).toEqual({ ETB: '5500.0000', USD: '400.0000' });
      expect(res.combined.totalRevenue).toBeNull();
      expect(res.combined.grossMargin).toBeNull();
    });

    it('paymentBalancesReport computes netPositionByCurrency and nulls combined netPosition when mixed', async () => {
      const prisma = {
        wholesaleInvoice: {
          findMany: jest.fn().mockResolvedValue([
            { invoiceNumber: 'INV-E', currency: 'ETB', total: '10000.00', paidAmount: '2000.00', dueDate: null, status: 'PARTIALLY_PAID', order: { currency: 'ETB', customer: { name: 'A' } }, payments: [] },
            { invoiceNumber: 'INV-U', currency: 'USD', total: '1000.00', paidAmount: '0.00', dueDate: null, status: 'ISSUED', order: { currency: 'USD', customer: { name: 'B' } }, payments: [] },
          ]),
        },
        supplierInvoice: {
          findMany: jest.fn().mockResolvedValue([
            { invoiceRef: 'SUP-E', currency: 'ETB', amount: '5000.00', paidAmount: '1000.00', dueDate: null, status: 'PARTIAL', supplier: { name: 'S1' }, payments: [] },
            { invoiceRef: 'SUP-U', currency: 'USD', amount: '1500.00', paidAmount: '0.00', dueDate: null, status: 'UNPAID', supplier: { name: 'S2' }, payments: [] },
          ]),
        },
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.paymentBalancesReport();

      expect(res.mixedCurrencies).toBe(true);
      expect(res.receivables.outstandingByCurrency).toEqual({ ETB: '8000.0000', USD: '1000.0000' });
      expect(res.payables.outstandingByCurrency).toEqual({ ETB: '4000.0000', USD: '1500.0000' });
      expect(res.netPositionByCurrency).toEqual({ ETB: '4000.0000', USD: '-500.0000' });
      expect(res.netPosition).toBeNull();
    });
  });

  describe('SalesService currency safety & historical cost snapshots', () => {
    it('blocks unclassified legacy variant from silently entering an ETB sale', async () => {
      const prisma = {
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'v-legacy',
              sku: 'LEG-01',
              retailPrice: '100.00',
              costPrice: '60.00',
              priceCurrency: null,
              costCurrency: null,
              product: { name: 'Legacy Phone' },
              barcodes: [],
            },
          ]),
        },
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            currency: 'ETB',
            items: [{ variantId: 'v-legacy', quantity: '1' }],
            payments: [{ method: 'CASH', amount: '100.00', currency: 'ETB' }],
          },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects mixed-currency cart lines when sale currency is omitted', async () => {
      const prisma = {
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'v-e', sku: 'E-1', retailPrice: '5000', costPrice: '3000', priceCurrency: 'ETB', costCurrency: 'ETB', product: { name: 'A' }, barcodes: [] },
            { id: 'v-u', sku: 'U-1', retailPrice: '100', costPrice: '60', priceCurrency: 'USD', costCurrency: 'USD', product: { name: 'B' }, barcodes: [] },
          ]),
        },
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await expect(
        svc.create(
          {
            branchId: 'b-1',
            warehouseId: 'wh-1',
            items: [
              { variantId: 'v-e', quantity: '1' },
              { variantId: 'v-u', quantity: '1' },
            ],
            payments: [{ method: 'CASH', amount: '5100' }],
          },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('snapshots unitCostSnapshot and costCurrency onto SaleItem at sale time', async () => {
      const createSaleItems = jest.fn().mockResolvedValue({ count: 1 });
      const tx = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'seq-1', value: '10' }])
          .mockResolvedValueOnce([{ onHandQty: '5', reservedQty: '0', repairResvQty: '0' }]),
        $executeRaw: jest.fn().mockResolvedValue(1),
        sale: { create: jest.fn().mockResolvedValue({ id: 'sale-1', receiptNumber: 'RET-000011', total: '10000.0000' }) },
        saleItem: { createMany: createSaleItems },
        salePayment: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
        stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
      };
      const prisma = {
        productVariant: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'v-etb',
              sku: 'ETB-1',
              retailPrice: '10000.00',
              costPrice: '6500.00',
              priceCurrency: 'ETB',
              costCurrency: 'ETB',
              product: { name: 'Phone' },
              barcodes: [],
            },
          ]),
        },
        sale: { findUnique: jest.fn().mockResolvedValue({ id: 'sale-1', items: [], payments: [] }) },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new SalesService(prisma as never, { log: jest.fn() } as never);
      await svc.create(
        {
          branchId: 'b-1',
          warehouseId: 'wh-1',
          currency: 'ETB',
          items: [{ variantId: 'v-etb', quantity: '1' }],
          payments: [{ method: 'CASH', amount: '10000.00', currency: 'ETB' }],
        },
        actor,
      );
      expect(createSaleItems).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              unitCostSnapshot: '6500.0000',
              costCurrency: 'ETB',
            }),
          ],
        }),
      );
    });
  });

  describe('CustomerCreditLimit per-currency enforcement & WholesaleInvoiceItem cost snapshots', () => {
    it('enforces USD credit limit independently from ETB credit limit', async () => {
      const prisma = {
        quotation: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'q-usd',
            status: 'SENT',
            currency: 'USD',
            total: '1200.0000',
            customerId: 'c-dual',
            salesOrder: null,
            items: [],
            customer: {
              id: 'c-dual',
              creditLimit: '500000.0000',
              creditCurrency: 'ETB',
              paymentTermDays: 30,
              creditLimits: [
                { currency: 'ETB', creditLimit: '500000.0000', paymentTermDays: 30 },
                { currency: 'USD', creditLimit: '1000.0000', paymentTermDays: 15 },
              ],
            },
          }),
        },
        wholesaleInvoice: {
          findMany: jest.fn().mockResolvedValue([]),
        },
      };
      const svc = new WholesaleService(prisma as never, { log: jest.fn() } as never);
      await expect(svc.convertToOrder('q-usd', {}, actor)).rejects.toThrow(BadRequestException);
    });

    it('snapshots unitCostSnapshot and costCurrency onto WholesaleInvoiceItem', async () => {
      const createInvItems = jest.fn().mockResolvedValue({ count: 1 });
      const tx = {
        $queryRaw: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'sq-1', value: '1' }]),
        $executeRaw: jest.fn().mockResolvedValue(1),
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'v-1',
            sku: 'SKU-1',
            costPrice: '200.00',
            costCurrency: 'USD',
            product: { name: 'Laptop' },
          }),
        },
        salesOrderItem: { update: jest.fn() },
        stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
        wholesaleInvoice: { create: jest.fn().mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-000002' }) },
        wholesaleInvoiceItem: { createMany: createInvItems },
        salesOrder: { update: jest.fn() },
      };
      const prisma = {
        salesOrder: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'ord-1',
            status: 'CONFIRMED',
            currency: 'USD',
            customerId: 'c-1',
            paymentTermDays: 15,
            items: [
              {
                id: 'oi-1',
                variantId: 'v-1',
                orderedQty: '2',
                invoicedQty: '0',
                unitPriceSnapshot: '350.00',
                discountPct: '0',
                taxPct: '0',
              },
            ],
            customer: { id: 'c-1' },
          }),
        },
        wholesaleInvoice: {
          findUnique: jest.fn().mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-000002', items: [], payments: [] }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new WholesaleService(prisma as never, { log: jest.fn() } as never);
      await svc.fulfillOrder('ord-1', { warehouseId: 'wh-1' }, actor);

      expect(createInvItems).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              unitCostSnapshot: '200.0000',
              costCurrency: 'USD',
            }),
          ],
        }),
      );
    });
  });

  describe('PurchaseOrder currency inheritance & mismatch rejection', () => {
    it('inherits PO currency onto PurchaseReceiptItem and rejects mismatched costCurrency', async () => {
      const createReceiptItem = jest.fn().mockResolvedValue({});
      const tx = {
        purchaseReceipt: { create: jest.fn().mockResolvedValue({ id: 'rcp-1' }) },
        stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
        $executeRaw: jest.fn().mockResolvedValue(1),
        purchaseReceiptItem: { create: createReceiptItem },
        purchaseOrderItem: { update: jest.fn() },
        purchaseOrder: { update: jest.fn() },
      };
      const prisma = {
        purchaseOrder: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'po-1',
            poNumber: 'PO-1',
            currency: 'ETB',
            status: 'APPROVED',
            items: [{ id: 'poi-1', variantId: 'v-1', orderedQty: '5', receivedQty: '0', agreedCost: '1000.00' }],
          }),
        },
        warehouse: { findUnique: jest.fn().mockResolvedValue({ id: 'wh-1' }) },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const svc = new PurchasingService(prisma as never, { log: jest.fn() } as never);

      // Mismatch rejected
      await expect(
        svc.receive(
          'po-1',
          { warehouseId: 'wh-1', items: [{ variantId: 'v-1', acceptedQty: '2', costCurrency: 'USD' }] },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);

      // Inherited when omitted
      await svc.receive(
        'po-1',
        { warehouseId: 'wh-1', items: [{ variantId: 'v-1', acceptedQty: '2' }] },
        actor,
      );
      expect(createReceiptItem).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ costCurrency: 'ETB' }),
        }),
      );
    });
  });

  describe('OnlineRefund restricted strictly to ETB', () => {
    it('rejects refund on non-ETB order and writes explicit ETB on valid order', async () => {
      const createRefund = jest.fn().mockResolvedValue({});
      const tx = {
        onlineRefund: { create: createRefund },
        stockMovement: { create: jest.fn() },
        onlineOrder: { update: jest.fn() },
        onlineOrderStatusHistory: { create: jest.fn() },
      };
      const prisma = {
        onlineOrder: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce({ id: 'oo-usd', currency: 'USD', total: '100.00', status: 'PAID', items: [], payments: [] })
            .mockResolvedValueOnce({ id: 'oo-etb', currency: 'ETB', total: '5000.00', status: 'CONFIRMED', warehouseId: 'wh-1', stockDeductedAt: null, items: [], payments: [{ id: 'op-1' }] })
            .mockResolvedValueOnce({ id: 'oo-etb', currency: 'ETB', total: '5000.00', status: 'REFUNDED', items: [], payments: [], refunds: [], statusHistory: [] }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const config = { get: jest.fn().mockReturnValue('test') } as unknown as ConfigService;
      const svc = new StoreOrdersService(prisma as never, config, { log: jest.fn() } as never);

      await expect(
        svc.adminCreateRefund('oo-usd', { amount: '50.00', reason: 'Test' }, actor),
      ).rejects.toThrow(BadRequestException);

      await svc.adminCreateRefund('oo-etb', { amount: '5000.00', reason: 'Customer cancelled' }, actor);
      expect(createRefund).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currency: 'ETB', amount: '5000.0000' }),
        }),
      );
    });
  });

  describe('Four scalar-nulling endpoints (wholesale, repair, inventory valuation, dashboard)', () => {
    it('wholesaleReport nulls combined scalars when ETB and USD invoices are mixed', async () => {
      const invoices = [
        { id: 'w1', currency: 'ETB', total: '1000.00', paidAmount: '400.00', creditNotes: [{ amount: '100.00', currency: 'ETB' }], order: { currency: 'ETB', orderRef: 'O1', customer: { id: 'c1', name: 'A' }, branch: { name: 'B' } }, items: [], payments: [] },
        { id: 'w2', currency: 'USD', total: '200.00', paidAmount: '50.00', creditNotes: [{ amount: '20.00', currency: 'USD' }], order: { currency: 'USD', orderRef: 'O2', customer: { id: 'c2', name: 'B' }, branch: { name: 'B' } }, items: [], payments: [] },
      ];
      const prisma = {
        wholesaleInvoice: { count: jest.fn(), findMany: jest.fn() },
        $transaction: jest.fn().mockResolvedValue([2, invoices]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.wholesaleReport({});
      expect(res.summary.mixedCurrencies).toBe(true);
      expect(res.summary.invoicedByCurrency).toEqual({ ETB: '1000.0000', USD: '200.0000' });
      expect(res.summary.totalInvoiced).toBeNull();
      expect(res.summary.totalPaid).toBeNull();
      expect(res.summary.totalOutstanding).toBeNull();
      expect(res.summary.totalCreditNotes).toBeNull();
    });

    it('repairReport nulls combined scalars when ETB and USD jobs are mixed', async () => {
      const jobs = [
        { id: 'j1', jobNumber: 'R1', status: 'INVOICED', currency: 'ETB', deviceBrand: 'A', deviceModel: '1', labourCharge: '500.00', customer: { name: 'C1' }, technician: null, branch: { name: 'B' }, parts: [], invoices: [{ currency: 'ETB', total: '500.00', paidAmount: '200.00', status: 'PARTIALLY_PAID' }] },
        { id: 'j2', jobNumber: 'R2', status: 'INVOICED', currency: 'USD', deviceBrand: 'B', deviceModel: '2', labourCharge: '40.00', customer: { name: 'C2' }, technician: null, branch: { name: 'B' }, parts: [], invoices: [{ currency: 'USD', total: '40.00', paidAmount: '40.00', status: 'PAID' }] },
      ];
      const prisma = {
        repairJob: { count: jest.fn(), findMany: jest.fn() },
        $transaction: jest.fn().mockResolvedValue([2, jobs]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.repairReport({});
      expect(res.summary.mixedCurrencies).toBe(true);
      expect(res.summary.invoicedByCurrency).toEqual({ ETB: '500.0000', USD: '40.0000' });
      expect(res.summary.totalRevenue).toBeNull();
      expect(res.summary.totalPaid).toBeNull();
      expect(res.summary.totalOutstanding).toBeNull();
      expect(res.summary.totalLabour).toBeNull();
      expect(res.summary.totalPartsCost).toBeNull();
    });

    it('inventoryValuationReport nulls combined scalars when ETB, USD, and NULL stock exist', async () => {
      const rows = [
        { variantId: 'v1', onHandQty: '2', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0', damagedQty: '0', quarantineQty: '0', inTransitQty: '0', writtenOffQty: '0', variant: { id: 'v1', sku: 'S1', costPrice: '1000', costCurrency: 'ETB', retailPrice: '1500', priceCurrency: 'ETB', wholesalePrice: '1200', reorderPoint: 1, attributes: {}, product: { name: 'P1', category: { name: 'C' }, brand: { name: 'B' } } }, warehouse: { name: 'W', branch: { name: 'BR' } } },
        { variantId: 'v2', onHandQty: '1', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0', damagedQty: '0', quarantineQty: '0', inTransitQty: '0', writtenOffQty: '0', variant: { id: 'v2', sku: 'S2', costPrice: '50', costCurrency: 'USD', retailPrice: '80', priceCurrency: 'USD', wholesalePrice: '65', reorderPoint: 1, attributes: {}, product: { name: 'P2', category: { name: 'C' }, brand: { name: 'B' } } }, warehouse: { name: 'W', branch: { name: 'BR' } } },
      ];
      const prisma = {
        stockBalance: { count: jest.fn(), findMany: jest.fn() },
        $transaction: jest.fn().mockResolvedValue([2, rows]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.inventoryValuationReport({});
      expect(res.summary.mixedCurrencies).toBe(true);
      expect(res.summary.costValuationByCurrency).toEqual({ ETB: '2000.0000', USD: '50.0000' });
      expect(res.summary.totalCostValuation).toBeNull();
      expect(res.summary.totalRetailValuation).toBeNull();
    });

    it('dashboardSummary nulls mixed revenue & overdue scalars and returns *ByCurrency maps', async () => {
      const prisma = {
        sale: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { total: '1100.00' }, _count: { id: 2 } }),
          groupBy: jest.fn().mockResolvedValue([
            { currency: 'ETB', _sum: { total: '1000.00' } },
            { currency: 'USD', _sum: { total: '100.00' } },
          ]),
        },
        wholesaleInvoice: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { total: '500.00', paidAmount: '100.00' }, _count: { id: 2 } }),
          groupBy: jest
            .fn()
            .mockResolvedValueOnce([{ currency: 'ETB', _sum: { total: '500.00' } }])
            .mockResolvedValueOnce([
              { currency: 'ETB', _sum: { total: '300.00', paidAmount: '50.00' } },
              { currency: null, _sum: { total: '200.00', paidAmount: '50.00' } },
            ]),
        },
        repairInvoice: {
          aggregate: jest.fn().mockResolvedValue({ _sum: { total: '0' }, _count: { id: 0 } }),
          groupBy: jest.fn().mockResolvedValue([]),
        },
        repairJob: { count: jest.fn().mockResolvedValue(0) },
        productVariant: { count: jest.fn().mockResolvedValue(0) },
        customer: { count: jest.fn().mockResolvedValue(0) },
        $queryRaw: jest.fn().mockResolvedValue([{ count: BigInt(0) }]),
      };
      const reports = new ReportsService(prisma as never);
      const res = await reports.dashboardSummary();
      expect(res.kpis.mixedCurrencies).toBe(true);
      expect(res.kpis.retailRevenue).toBeNull();
      expect(res.kpis.totalRevenue).toBeNull();
      expect(res.kpis.overdueOutstanding).toBeNull();
      expect(res.kpis.overdueOutstandingByCurrency).toEqual({
        ETB: '250.0000',
        UNSPECIFIED: '150.0000',
      });
    });
  });
});
