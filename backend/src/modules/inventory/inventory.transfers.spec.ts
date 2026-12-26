import { BadRequestException, ConflictException } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { UserPayload } from '../../common/types/user-payload.type';

const actor: UserPayload = {
  sub: 'u-inv',
  email: 'inv@eims.local',
  firstName: 'Inv',
  lastName: 'Controller',
  roles: ['INVENTORY_CONTROLLER'],
  permissions: ['inventory:read', 'inventory:transfer'],
  assignedBranchIds: ['b-1'],
  isGlobalScope: true,
};

describe('InventoryService — Stock Transfers', () => {
  it('rejects transfers between the same source and destination warehouse', async () => {
    const svc = new InventoryService({} as never, { log: jest.fn() } as never);
    await expect(
      svc.createTransfer(
        {
          fromWarehouseId: 'wh-1',
          toWarehouseId: 'wh-1',
          items: [{ variantId: 'v-1', requestedQty: '5' }],
        },
        actor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('dispatches transfer atomically with row lock and updates source ON_HAND / destination IN_TRANSIT', async () => {
    const createMovement = jest.fn().mockResolvedValue({ id: 'mv-1' });
    const updateItem = jest.fn().mockResolvedValue({});
    const tx = {
      stockTransfer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      stockMovement: { create: createMovement },
      stockTransferItem: { update: updateItem },
      $queryRaw: jest.fn().mockResolvedValue([{ onHandQty: '10', reservedQty: '2', repairResvQty: '0', onlineResvQty: '0' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      stockTransfer: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'tr-1',
            status: 'CONFIRMED',
            fromWarehouseId: 'wh-a',
            toWarehouseId: 'wh-b',
            items: [{ id: 'ti-1', variantId: 'v-1', requestedQty: '5.0000' }],
          })
          .mockResolvedValueOnce({
            id: 'tr-1',
            status: 'DISPATCHED',
            items: [{ id: 'ti-1', variantId: 'v-1', requestedQty: '5.0000', dispatchedQty: '5.0000' }],
          }),
      },
      productVariant: { findMany: jest.fn().mockResolvedValue([{ id: 'v-1', sku: 'SKU-1', product: { name: 'Phone' } }]) },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const svc = new InventoryService(prisma as never, { log: jest.fn() } as never);
    const res = await svc.dispatchTransfer('tr-1', {}, actor);
    expect(res.status).toBe('DISPATCHED');
    expect(createMovement).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'TRANSFER_OUT',
          warehouseId: 'wh-a',
          quantity: '-5.0000',
        }),
      }),
    );
    // 2 applyStockDelta calls (source ON_HAND + dest IN_TRANSIT), each executes INSERT-if-absent + UPDATE
    expect(tx.$executeRaw).toHaveBeenCalledTimes(4);
  });

  it('prevents concurrent double-dispatch via atomic status updateMany guard', async () => {
    const tx = {
      stockTransfer: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };
    const prisma = {
      stockTransfer: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tr-1',
          status: 'CONFIRMED',
          fromWarehouseId: 'wh-a',
          toWarehouseId: 'wh-b',
          items: [{ id: 'ti-1', variantId: 'v-1', requestedQty: '2' }],
        }),
      },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const svc = new InventoryService(prisma as never, { log: jest.fn() } as never);
    await expect(svc.dispatchTransfer('tr-1', {}, actor)).rejects.toThrow(ConflictException);
  });

  it('routes transfer shortage to QUARANTINE on receipt so stock stays conserved', async () => {
    const createMovement = jest.fn().mockResolvedValue({ id: 'mv-2' });
    const tx = {
      stockTransfer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      stockMovement: { create: createMovement },
      stockTransferItem: { update: jest.fn().mockResolvedValue({}) },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      stockTransfer: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'tr-2',
            status: 'DISPATCHED',
            fromWarehouseId: 'wh-a',
            toWarehouseId: 'wh-b',
            items: [{ id: 'ti-2', variantId: 'v-1', requestedQty: '5', dispatchedQty: '5' }],
          })
          .mockResolvedValueOnce({
            id: 'tr-2',
            status: 'RECEIVED',
            items: [{ id: 'ti-2', variantId: 'v-1', requestedQty: '5', dispatchedQty: '5', receivedQty: '3' }],
          }),
      },
      productVariant: { findMany: jest.fn().mockResolvedValue([{ id: 'v-1', sku: 'SKU-1', product: { name: 'Phone' } }]) },
      $transaction: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const svc = new InventoryService(prisma as never, { log: jest.fn() } as never);
    await svc.receiveTransfer(
      'tr-2',
      { items: [{ variantId: 'v-1', receivedQty: '3', discrepancyNotes: '2 damaged in transit' }] },
      actor,
    );

    expect(createMovement).toHaveBeenCalledTimes(2);
    expect(createMovement).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({ movementType: 'TRANSFER_IN', quantity: '3.0000', toState: 'ON_HAND' }),
      }),
    );
    expect(createMovement).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'DAMAGE_RECLASSIFY',
          quantity: '2.0000',
          fromState: 'IN_TRANSIT',
          toState: 'QUARANTINE',
          reasonCode: 'TRANSFER_SHORTAGE',
        }),
      }),
    );
  });
});
