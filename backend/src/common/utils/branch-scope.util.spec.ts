import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  assertBranchAccess,
  branchIdWhere,
  getAuthorizedBranchIds,
  resolveScopedBranchIds,
} from './branch-scope.util';
import { UserPayload } from '../types/user-payload.type';
import { RbacGuard } from '../guards/rbac.guard';
import { ROLE_CATALOG } from '../../modules/roles/role-catalog';
import { SalesService } from '../../modules/sales/sales.service';
import { WholesaleService } from '../../modules/wholesale/wholesale.service';
import { RepairService } from '../../modules/repair/repair.service';
import { InventoryService } from '../../modules/inventory/inventory.service';
import { PurchasingService } from '../../modules/purchasing/purchasing.service';

const branchAActor: UserPayload = {
  sub: 'user-a',
  email: 'mgr-a@eims.local',
  firstName: 'Mgr',
  lastName: 'A',
  roles: ['BRANCH_MANAGER'],
  permissions: ROLE_CATALOG.BRANCH_MANAGER,
  assignedBranchIds: ['branch-a'],
  isGlobalScope: false,
};

const noBranchActor: UserPayload = {
  sub: 'user-none',
  email: 'nobranches@eims.local',
  firstName: 'No',
  lastName: 'Branch',
  roles: ['CASHIER'],
  permissions: ROLE_CATALOG.CASHIER,
  assignedBranchIds: [],
  isGlobalScope: false,
};

const invalidBranchActor: UserPayload = {
  ...noBranchActor,
  assignedBranchIds: ['', '   '],
};

const globalActor: UserPayload = {
  sub: 'admin-1',
  email: 'admin@eims.local',
  firstName: 'Admin',
  lastName: 'One',
  roles: ['ADMIN'],
  permissions: ['*'],
  assignedBranchIds: [],
  isGlobalScope: true,
};

const auditorActor: UserPayload = {
  sub: 'auditor-1',
  email: 'auditor@eims.local',
  firstName: 'Aud',
  lastName: 'Itor',
  roles: ['AUDITOR'],
  permissions: ROLE_CATALOG.AUDITOR,
  assignedBranchIds: [],
  isGlobalScope: true,
};

describe('branch-scope.util (AUD-02)', () => {
  it('allows global-scope roles for any branch and returns unrestricted filter', () => {
    expect(() => assertBranchAccess(globalActor, 'branch-z', 'sale')).not.toThrow();
    expect(resolveScopedBranchIds(globalActor)).toBeUndefined();
    expect(resolveScopedBranchIds(globalActor, 'branch-z')).toEqual(['branch-z']);
    expect(branchIdWhere(globalActor)).toEqual({});
  });

  it('allows same-branch access and rejects cross-branch access for non-global users', () => {
    expect(() => assertBranchAccess(branchAActor, 'branch-a', 'sale')).not.toThrow();
    expect(() => assertBranchAccess(branchAActor, 'branch-b', 'sale')).toThrow(ForbiddenException);
    expect(resolveScopedBranchIds(branchAActor)).toEqual(['branch-a']);
    expect(resolveScopedBranchIds(branchAActor, 'branch-a')).toEqual(['branch-a']);
    expect(() => resolveScopedBranchIds(branchAActor, 'branch-b')).toThrow(ForbiddenException);
    expect(branchIdWhere(branchAActor)).toEqual({ branchId: 'branch-a' });
  });

  it('fails closed when a non-global user has missing, empty, or blank branch assignments', () => {
    expect(() => getAuthorizedBranchIds(noBranchActor)).toThrow(ForbiddenException);
    expect(() => getAuthorizedBranchIds(invalidBranchActor)).toThrow(ForbiddenException);
    expect(() => assertBranchAccess(noBranchActor, 'branch-a', 'sale')).toThrow(ForbiddenException);
    expect(() => assertBranchAccess(branchAActor, null, 'supplier invoice')).toThrow(ForbiddenException);
  });

  it('supports multi-branch non-global users', () => {
    const multiActor: UserPayload = {
      ...branchAActor,
      assignedBranchIds: ['branch-a', 'branch-c'],
    };
    expect(() => assertBranchAccess(multiActor, 'branch-c', 'repair job')).not.toThrow();
    expect(() => assertBranchAccess(multiActor, 'branch-b', 'repair job')).toThrow(ForbiddenException);
    expect(branchIdWhere(multiActor)).toEqual({ branchId: { in: ['branch-a', 'branch-c'] } });
  });
});

describe('AUD-01 RbacGuard enforcement for AUDITOR role', () => {
  it('blocks AUDITOR from purchasing:pay and allows purchasing:read', () => {
    const makeCtx = (user: UserPayload) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as unknown as ExecutionContext;

    const payReflector = { getAllAndOverride: jest.fn().mockReturnValue('purchasing:pay') } as unknown as Reflector;
    const readReflector = { getAllAndOverride: jest.fn().mockReturnValue('purchasing:read') } as unknown as Reflector;

    expect(() => new RbacGuard(payReflector).canActivate(makeCtx(auditorActor))).toThrow(ForbiddenException);
    expect(new RbacGuard(readReflector).canActivate(makeCtx(auditorActor))).toBe(true);
  });
});

describe('Cross-branch record-ID isolation across operational services (AUD-02)', () => {
  const audit = { log: jest.fn() } as never;

  it('SalesService rejects cross-branch findOne, void, and createReturn by record ID', async () => {
    const prisma = {
      sale: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sale-b',
          branchId: 'branch-b',
          status: 'COMPLETED',
          items: [],
          payments: [],
        }),
      },
    };
    const svc = new SalesService(prisma as never, audit);
    await expect(svc.findOne('sale-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.void('sale-b', { reason: 'test' }, branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(
      svc.createReturn({ saleId: 'sale-b', reason: 'test', items: [] }, branchAActor),
    ).rejects.toThrow(ForbiddenException);
    // Global actor passes branch check
    await expect(svc.findOne('sale-b', globalActor)).resolves.toMatchObject({ id: 'sale-b' });
  });

  it('WholesaleService rejects cross-branch quotation, order, invoice, and payment access', async () => {
    const prisma = {
      quotation: {
        findUnique: jest.fn().mockResolvedValue({ id: 'q-b', branchId: 'branch-b', status: 'DRAFT' }),
      },
      salesOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'o-b', branchId: 'branch-b', status: 'CONFIRMED', items: [] }),
      },
      wholesaleInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv-b',
          status: 'ISSUED',
          order: { branchId: 'branch-b' },
          items: [],
        }),
      },
    };
    const svc = new WholesaleService(prisma as never, audit);
    await expect(svc.findOneQuotation('q-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.sendQuotation('q-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.findOneOrder('o-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.cancelOrder('o-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.findOneInvoice('inv-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(
      svc.recordPayment('inv-b', { method: 'CASH', amount: '10' }, branchAActor),
    ).rejects.toThrow(ForbiddenException);
    await expect(svc.findOneInvoice('inv-b', globalActor)).resolves.toMatchObject({ id: 'inv-b' });
  });

  it('RepairService rejects cross-branch job, warranty, invoice, and payment access', async () => {
    const prisma = {
      repairJob: {
        findUnique: jest.fn().mockResolvedValue({ id: 'job-b', branchId: 'branch-b', status: 'INTAKE_RECEIVED' }),
      },
      repairInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rinv-b',
          status: 'ISSUED',
          repairJob: { branchId: 'branch-b' },
        }),
      },
    };
    const svc = new RepairService(prisma as never, audit);
    await expect(svc.findOne('job-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.checkWarranty('job-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.findJobInvoices('job-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(
      svc.recordPayment('job-b', 'rinv-b', { method: 'CASH', amount: '50' }, branchAActor),
    ).rejects.toThrow(ForbiddenException);
    await expect(svc.findOne('job-b', globalActor)).resolves.toMatchObject({ id: 'job-b' });
  });

  it('InventoryService rejects cross-branch warehouse, count, and transfer access', async () => {
    const prisma = {
      warehouse: {
        findUnique: jest.fn().mockResolvedValue({ id: 'wh-b', branchId: 'branch-b', isActive: true }),
      },
      stockCount: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sc-b',
          status: 'IN_PROGRESS',
          items: [],
          warehouse: { id: 'wh-b', name: 'WH B', branchId: 'branch-b' },
        }),
      },
      stockTransfer: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tr-b',
          status: 'DRAFT',
          items: [],
          fromWarehouse: { id: 'wh-b', name: 'WH B', branchId: 'branch-b' },
          toWarehouse: { id: 'wh-c', name: 'WH C', branchId: 'branch-c' },
        }),
      },
      stockBalance: {
        findUnique: jest.fn(),
      },
    };
    const svc = new InventoryService(prisma as never, audit);
    await expect(svc.getVariantBalance('v-1', 'wh-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.getStockCount('sc-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.getTransfer('tr-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.confirmTransfer('tr-b', branchAActor)).rejects.toThrow(ForbiddenException);
  });

  it('PurchasingService rejects cross-branch PO, unlinked invoice, payment, and supplier return access', async () => {
    const tx = {
      supplierInvoice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sinv-b',
          status: 'UNPAID',
          po: { id: 'po-b', branchId: 'branch-b' },
        }),
      },
    };
    const prisma = {
      purchaseOrder: {
        findUnique: jest.fn().mockResolvedValue({ id: 'po-b', branchId: 'branch-b', status: 'DRAFT' }),
      },
      supplierInvoice: tx.supplierInvoice,
      supplierReturn: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sret-b',
          status: 'PENDING',
          warehouseId: 'wh-b',
        }),
      },
      warehouse: {
        findUnique: jest.fn().mockResolvedValue({ id: 'wh-b', branchId: 'branch-b', isActive: true }),
      },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const svc = new PurchasingService(prisma as never, audit);
    await expect(svc.findOne('po-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.approve('po-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.getInvoice('sinv-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(
      svc.recordInvoicePayment('sinv-b', { method: 'BANK_TRANSFER', amount: '100' }, branchAActor),
    ).rejects.toThrow(ForbiddenException);
    await expect(svc.getReturn('sret-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.cancelReturn('sret-b', branchAActor)).rejects.toThrow(ForbiddenException);
    await expect(svc.findOne('po-b', globalActor)).resolves.toMatchObject({ id: 'po-b' });
  });
});
