import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AdminCustomerAccountsController } from './admin-customer-accounts.controller';
import { AdminCustomerAccountsService } from './admin-customer-accounts.service';
import { CustomerAuthService } from './customer-auth.service';
import { StoreCartService } from './store-cart.service';
import { StoreOrdersService } from './store-orders.service';
import { StorefrontCatalogService } from './storefront-catalog.service';
import { ProductsController } from '../products/products.controller';
import { ProductsService } from '../products/products.service';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { UserPayload } from '../../common/types/user-payload.type';

const staffManager: UserPayload = {
  sub: 'staff-mgr-1',
  email: 'mgr@eims.local',
  firstName: 'Branch',
  lastName: 'Manager',
  roles: ['BRANCH_MANAGER'],
  permissions: ['online-orders:read', 'online-orders:manage', 'products:edit', 'products:publish'],
  assignedBranchIds: ['br-1'],
  isGlobalScope: false,
};

const staffNoPublish: UserPayload = {
  sub: 'staff-edit-1',
  email: 'editor@eims.local',
  firstName: 'Catalog',
  lastName: 'Editor',
  roles: ['PURCHASING_OFFICER'],
  permissions: ['products:create', 'products:edit'],
  assignedBranchIds: ['br-1'],
  isGlobalScope: false,
};

describe('Online Store Remaining Gaps — Unit & Security Tests', () => {
  describe('AdminCustomerAccountsController & Service (RBAC + security)', () => {
    const reflector = new Reflector();

    it('is never @Public() and enforces staff RBAC permissions on every route', () => {
      const clsPublic = reflector.get<boolean>('isPublic', AdminCustomerAccountsController);
      expect(clsPublic).toBeUndefined();

      expect(reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.list)).toBe(
        'online-orders:read',
      );
      expect(reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.detail)).toBe(
        'online-orders:read',
      );
      expect(reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.setStatus)).toBe(
        'online-orders:manage',
      );
      expect(reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.unlock)).toBe(
        'online-orders:manage',
      );
      expect(
        reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.revokeSessions),
      ).toBe('online-orders:manage');
      expect(
        reflector.get<string>(PERMISSION_KEY, AdminCustomerAccountsController.prototype.resetPassword),
      ).toBe('online-orders:manage');
    });

    it('never selects passwordHash in list() or detail()', async () => {
      const count = jest.fn().mockResolvedValue(0);
      const findMany = jest.fn().mockResolvedValue([]);
      const findUnique = jest.fn().mockResolvedValue({ id: 'acc-1', email: 'c@example.com' });
      const prisma = {
        customerAccount: { count, findMany, findUnique },
        $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
      };
      const audit = { log: jest.fn() };
      const svc = new AdminCustomerAccountsService(prisma as never, audit as never);

      await svc.list({ page: 1, limit: 20 });
      expect(findMany.mock.calls[0][0].select.passwordHash).toBeUndefined();

      await svc.detail('acc-1');
      expect(findUnique.mock.calls[0][0].select.passwordHash).toBeUndefined();
    });

    it('deactivating an account revokes active refresh tokens and audits the action', async () => {
      const updateAccount = jest.fn().mockResolvedValue({});
      const updateTokens = jest.fn().mockResolvedValue({ count: 2 });
      const tx = {
        customerAccount: { update: updateAccount },
        customerRefreshToken: { updateMany: updateTokens },
      };
      const prisma = {
        customerAccount: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce({ id: 'acc-1', email: 'buyer@example.com', isActive: true })
            .mockResolvedValueOnce({ id: 'acc-1', email: 'buyer@example.com', isActive: false }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const audit = { log: jest.fn().mockResolvedValue(undefined) };
      const svc = new AdminCustomerAccountsService(prisma as never, audit as never);

      await svc.setActive('acc-1', false, 'Fraud suspicion', staffManager);
      expect(updateAccount).toHaveBeenCalledWith({ where: { id: 'acc-1' }, data: { isActive: false } });
      expect(updateTokens).toHaveBeenCalledWith(
        expect.objectContaining({ where: { customerAccountId: 'acc-1', revokedAt: null } }),
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CUSTOMER_ACCOUNT_DEACTIVATED', entityId: 'acc-1' }),
      );
    });

    it('issuing a temporary password hashes it, revokes sessions, and never logs the plaintext', async () => {
      const updateAccount = jest.fn().mockResolvedValue({});
      const updateTokens = jest.fn().mockResolvedValue({ count: 1 });
      const tx = {
        customerAccount: { update: updateAccount },
        customerRefreshToken: { updateMany: updateTokens },
      };
      const prisma = {
        customerAccount: {
          findUnique: jest.fn().mockResolvedValue({ id: 'acc-1', email: 'buyer@example.com' }),
        },
        $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
      };
      const audit = { log: jest.fn().mockResolvedValue(undefined) };
      const svc = new AdminCustomerAccountsService(prisma as never, audit as never);

      const res = await svc.issueTemporaryPassword('acc-1', 'Verified by phone', staffManager);
      expect(res.temporaryPassword).toMatch(/^Eims!/);
      const savedData = updateAccount.mock.calls[0][0].data;
      expect(savedData.passwordHash).not.toBe(res.temporaryPassword);
      expect(savedData.passwordHash).toContain('$argon2');
      expect(savedData.failedLoginCount).toBe(0);
      expect(savedData.lockedUntil).toBeNull();
      expect(updateTokens).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(audit.log.mock.calls[0][0])).not.toContain(res.temporaryPassword);
    });
  });

  describe('Product Variant Online Controls (RBAC + pricing validation)', () => {
    it('blocks staff without products:publish from changing isPublishedOnline', () => {
      const mockService = {
        updateVariant: jest.fn(),
        createVariant: jest.fn(),
      } as unknown as ProductsService;
      const controller = new ProductsController(mockService);

      expect(() =>
        controller.updateVariant('var-1', { isPublishedOnline: true }, staffNoPublish),
      ).toThrow(ForbiddenException);
      expect(() =>
        controller.createVariant(
          'prod-1',
          {
            sku: 'SKU-NEW',
            retailPrice: '100',
            wholesalePrice: '90',
            costPrice: '70',
            isPublishedOnline: true,
          },
          staffNoPublish,
        ),
      ).toThrow(ForbiddenException);
      expect(mockService.updateVariant).not.toHaveBeenCalled();
    });

    it('rejects onlinePrice <= 0 and persists valid onlinePrice + isPublishedOnline', async () => {
      const update = jest.fn().mockResolvedValue({
        id: 'var-1',
        sku: 'SKU-1',
        isPublishedOnline: true,
        onlinePrice: '42000.00',
      });
      const prisma = {
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({ id: 'var-1', sku: 'SKU-1' }),
          update,
        },
      };
      const audit = { log: jest.fn().mockResolvedValue(undefined) };
      const svc = new ProductsService(prisma as never, audit as never);

      await expect(
        svc.updateVariant('var-1', { onlinePrice: '0' }, staffManager),
      ).rejects.toThrow(BadRequestException);

      await svc.updateVariant(
        'var-1',
        { isPublishedOnline: true, onlinePrice: '42000.00' },
        staffManager,
      );
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'var-1' },
          data: expect.objectContaining({
            isPublishedOnline: true,
            onlinePrice: '42000.00',
          }),
        }),
      );
    });

    it('blocks adding an unpublished variant to the public shopping cart', async () => {
      const prisma = {
        setting: { findUnique: jest.fn().mockResolvedValue({ value: 'true' }) },
        productVariant: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'var-hidden',
            sku: 'SKU-HIDDEN',
            isActive: true,
            isPublishedOnline: false,
            product: { isActive: true, isPublished: true, name: 'Internal Item' },
          }),
        },
      };
      const cartSvc = new StoreCartService(prisma as never);
      await expect(cartSvc.addOrUpdateItem('var-hidden', '1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('Customer Address Ownership', () => {
    it('prevents a customer from updating or deleting another customer address', async () => {
      const prisma = {
        customerAddress: {
          findFirst: jest.fn().mockResolvedValue(null),
          update: jest.fn(),
          delete: jest.fn(),
        },
      };
      const svc = new CustomerAuthService(
        prisma as never,
        {} as never,
        {} as never,
        { log: jest.fn() } as never,
      );

      await expect(
        svc.updateAddress('customer-A', 'addr-owned-by-B', { city: 'Adama' }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.customerAddress.findFirst).toHaveBeenCalledWith({
        where: { id: 'addr-owned-by-B', customerAccountId: 'customer-A' },
      });

      await expect(svc.deleteAddress('customer-A', 'addr-owned-by-B')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.customerAddress.delete).not.toHaveBeenCalled();
    });
  });

  describe('Bank Transfer Instructions & Proof Upload Restrictions', () => {
    it('exposes configurable bank transfer instructions from settings (fallback to env)', async () => {
      const prisma = {
        setting: {
          findMany: jest
            .fn()
            .mockResolvedValue([
              { key: 'onlineBankTransferInstructions', value: 'CBE Acct 1000123456789 (EIMS PLC)' },
            ]),
        },
        category: { findMany: jest.fn().mockResolvedValue([]) },
        brand: { findMany: jest.fn().mockResolvedValue([]) },
        warehouse: { count: jest.fn().mockResolvedValue(1) },
      };
      const config = {
        get: jest.fn(() => 'Fallback instructions'),
      } as unknown as ConfigService;
      const svc = new StorefrontCatalogService(prisma as never, config);

      const meta = await svc.getMeta();
      expect(meta.store.bankTransferInstructions).toBe('CBE Acct 1000123456789 (EIMS PLC)');
    });

    it('rejects bank proof upload for PAID, CANCELLED, or non-image files', async () => {
      const config = { get: jest.fn() } as unknown as ConfigService;
      const audit = { log: jest.fn() };
      const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      const fakeFile = {
        originalname: 'slip.png',
        mimetype: 'image/png',
        size: 9,
        buffer: Buffer.from('not-a-png'),
      };

      const prismaPaid = {
        onlineOrder: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ord-1',
            paymentMethod: 'BANK_TRANSFER',
            paymentStatus: 'PAID',
            status: 'CONFIRMED',
            payments: [{ id: 'pay-1' }],
          }),
        },
      };
      const svcPaid = new StoreOrdersService(prismaPaid as never, config, audit as never);
      await expect(
        svcPaid.uploadBankProof('ONL-1', undefined, 'cust-1', { ...fakeFile, buffer: pngBuffer } as never),
      ).rejects.toThrow(ConflictException);

      const prismaCancelled = {
        onlineOrder: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ord-2',
            paymentMethod: 'BANK_TRANSFER',
            paymentStatus: 'UNPAID',
            status: 'CANCELLED',
            payments: [{ id: 'pay-2' }],
          }),
        },
      };
      const svcCancelled = new StoreOrdersService(prismaCancelled as never, config, audit as never);
      await expect(
        svcCancelled.uploadBankProof('ONL-2', undefined, 'cust-1', { ...fakeFile, buffer: pngBuffer } as never),
      ).rejects.toThrow(BadRequestException);

      const prismaPending = {
        onlineOrder: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'ord-3',
            paymentMethod: 'BANK_TRANSFER',
            paymentStatus: 'UNPAID',
            status: 'PENDING_PAYMENT',
            payments: [{ id: 'pay-3' }],
          }),
        },
      };
      const svcPending = new StoreOrdersService(prismaPending as never, config, audit as never);
      await expect(
        svcPending.uploadBankProof('ONL-3', undefined, 'cust-1', fakeFile as never),
      ).rejects.toThrow(BadRequestException);
    });

    it('masks internal bankReceiptPath filename in listCustomerOrders()', async () => {
      const prisma = {
        onlineOrder: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'ord-1',
              orderNumber: 'ONL-100',
              payments: [
                {
                  id: 'pay-1',
                  provider: 'BANK_TRANSFER',
                  status: 'AWAITING_VERIFICATION',
                  amount: '1000',
                  currency: 'ETB',
                  bankReceiptPath: 'secret-uuid.png',
                  createdAt: new Date(),
                },
              ],
            },
          ]),
        },
      };
      const svc = new StoreOrdersService(prisma as never, { get: jest.fn() } as never, { log: jest.fn() } as never);
      const orders = await svc.listCustomerOrders('cust-1');
      expect(orders[0].payments[0].hasBankReceipt).toBe(true);
      expect((orders[0].payments[0] as unknown as Record<string, unknown>).bankReceiptPath).toBeUndefined();
    });
  });
});
