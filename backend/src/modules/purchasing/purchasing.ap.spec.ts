import { BadRequestException, ConflictException } from '@nestjs/common';
import { PurchasingService } from './purchasing.service';
import { UserPayload } from '../../common/types/user-payload.type';

const actor: UserPayload = {
  sub: 'u-ap',
  email: 'ap@eims.local',
  firstName: 'AP',
  lastName: 'Officer',
  roles: ['ACCOUNTANT'],
  permissions: ['purchasing:read', 'purchasing:invoice', 'purchasing:pay', 'purchasing:return'],
  assignedBranchIds: ['b-1'],
  isGlobalScope: true,
};

describe('PurchasingService — Supplier Invoices, Payments & Returns', () => {
  it('inherits PO currency onto supplier invoice and rejects currency mismatch', async () => {
    const createInv = jest.fn().mockResolvedValue({ id: 'si-1', currency: 'USD' });
    const prisma = {
      supplier: { findUnique: jest.fn().mockResolvedValue({ id: 's-1' }) },
      purchaseOrder: { findUnique: jest.fn().mockResolvedValue({ id: 'po-1', supplierId: 's-1', currency: 'USD' }) },
      supplierInvoice: {
        create: createInv,
        findUnique: jest.fn().mockResolvedValue({
          id: 'si-1',
          amount: '500.0000',
          paidAmount: '0.0000',
          currency: 'USD',
          payments: [],
        }),
      },
    };
    const svc = new PurchasingService(prisma as never, { log: jest.fn() } as never);

    await expect(
      svc.createInvoice(
        { supplierId: 's-1', poId: 'po-1', invoiceRef: 'INV-1', amount: '500.00', currency: 'ETB' },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);

    await svc.createInvoice(
      { supplierId: 's-1', poId: 'po-1', invoiceRef: 'INV-1', amount: '500.00' },
      actor,
    );
    expect(createInv).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currency: 'USD', amount: '500.0000' }),
      }),
    );
  });

  it('rejects mismatched currency and overpayment, and handles optimistic concurrency on supplier payments', async () => {
    const tx = {
      supplierInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'si-1',
          amount: '1000.0000',
          paidAmount: '400.0000',
          currency: 'ETB',
          status: 'PARTIAL',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      supplierPayment: { create: jest.fn() },
    };
    const prisma = {
      ...tx,
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const svc = new PurchasingService(prisma as never, { log: jest.fn() } as never);

    await expect(
      svc.recordInvoicePayment('si-1', { amount: '100.00', currency: 'USD', method: 'BANK_TRANSFER' }, actor),
    ).rejects.toThrow(BadRequestException);

    await expect(
      svc.recordInvoicePayment('si-1', { amount: '700.00', currency: 'ETB', method: 'BANK_TRANSFER' }, actor),
    ).rejects.toThrow(BadRequestException);

    await expect(
      svc.recordInvoicePayment('si-1', { amount: '600.00', currency: 'ETB', method: 'BANK_TRANSFER' }, actor),
    ).rejects.toThrow(ConflictException);
  });

  it('records full supplier payment and transitions status to PAID', async () => {
    const createPay = jest.fn().mockResolvedValue({});
    const tx = {
      supplierInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'si-2',
          amount: '1000.0000',
          paidAmount: '400.0000',
          currency: 'ETB',
          status: 'PARTIAL',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      supplierPayment: { create: createPay },
    };
    const prisma = {
      ...tx,
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const svc = new PurchasingService(prisma as never, { log: jest.fn() } as never);
    const res = await svc.recordInvoicePayment(
      'si-2',
      { amount: '600.00', method: 'BANK_TRANSFER', reference: 'TX-99' },
      actor,
    );
    expect(res.status).toBe('PAID');
    expect(res.paidAmount).toBe('1000.0000');
    expect(createPay).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ currency: 'ETB', amount: '600.0000', reference: 'TX-99' }),
      }),
    );
  });

  it('approves supplier return atomically and posts SUPPLIER_RETURN movement', async () => {
    const createMovement = jest.fn().mockResolvedValue({ id: 'mv-ret-1' });
    const tx = {
      supplierReturn: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      stockMovement: { create: createMovement },
      supplierReturnItem: { update: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([{ onHandQty: '10', reservedQty: '0', repairResvQty: '0', onlineResvQty: '0' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      supplierReturn: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'sr-1',
            status: 'PENDING',
            warehouseId: 'wh-1',
            reason: 'Defective lot',
            items: [{ id: 'sri-1', variantId: 'v-1', quantity: '3.0000', fromState: 'ON_HAND' }],
          })
          .mockResolvedValueOnce({ id: 'sr-1', status: 'APPROVED', items: [] }),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const svc = new PurchasingService(prisma as never, { log: jest.fn() } as never);
    const res = await svc.approveReturn('sr-1', actor);
    expect(res.status).toBe('APPROVED');
    expect(createMovement).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'SUPPLIER_RETURN',
          quantity: '-3.0000',
        }),
      }),
    );
  });
});
