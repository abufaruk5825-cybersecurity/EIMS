import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { buildMeta } from '../../common/dto/pagination.dto';
import {
  CreateAdjustmentDto,
  StartStockCountDto,
  SubmitCountItemsDto,
  StockMovementFilterDto,
} from './dto/inventory.dto';
import {
  CreateStockTransferDto,
  DispatchStockTransferDto,
  ReceiveStockTransferDto,
} from './dto/transfer.dto';
import { applyStockDelta, availableToSellForUpdate } from '../../common/utils/sequence.util';
import {
  assertBranchAccess,
  branchIdWhere,
  getAuthorizedBranchIds,
} from '../../common/utils/branch-scope.util';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async assertWarehouseAccess(actor: UserPayload | undefined, warehouseId: string): Promise<void> {
    if (!actor || actor.isGlobalScope) return;
    const wh = await this.prisma.warehouse.findUnique({
      where: { id: warehouseId },
      select: { branchId: true },
    });
    if (!wh) throw new NotFoundException('Warehouse not found');
    assertBranchAccess(actor, wh.branchId, 'warehouse');
  }

  private async warehouseFilter(actor: UserPayload | undefined, warehouseId?: string) {
    if (!actor || actor.isGlobalScope) {
      return warehouseId ? { warehouseId } : {};
    }
    if (warehouseId) {
      await this.assertWarehouseAccess(actor, warehouseId);
      return { warehouseId };
    }
    const allowed = getAuthorizedBranchIds(actor);
    return { warehouse: { branchId: allowed.length === 1 ? allowed[0] : { in: allowed } } };
  }

  // ── Stock balances ────────────────────────────────────────────────────────

  async getStockBalances(
    warehouseId?: string,
    categoryId?: string,
    page = 1,
    limit = 50,
    actor?: UserPayload,
  ) {
    const whWhere = await this.warehouseFilter(actor, warehouseId);
    const where = {
      ...whWhere,
      ...(categoryId
        ? { variant: { product: { categoryId } } }
        : {}),
    };

    const [total, balances] = await this.prisma.$transaction([
      this.prisma.stockBalance.count({ where }),
      this.prisma.stockBalance.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { variant: { sku: 'asc' } },
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              attributes: true,
              costPrice: true,
              costCurrency: true,
              priceCurrency: true,
              reorderPoint: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  category: { select: { id: true, name: true } },
                  brand: { select: { id: true, name: true } },
                },
              },
            },
          },
          warehouse: {
            select: { id: true, name: true, branch: { select: { id: true, name: true } } },
          },
        },
      }),
    ]);

    // Annotate with available-to-sell, cost valuation, and low-stock flag
    const data = balances.map((b) => {
      const onHand = new Decimal(b.onHandQty);
      const available = onHand
        .minus(b.reservedQty)
        .minus(b.repairResvQty)
        .minus((b as { onlineResvQty?: Decimal }).onlineResvQty ?? 0);
      const costPrice = new Decimal(String(b.variant.costPrice ?? '0'));
      const isLowStock = available.lte(b.variant.reorderPoint);
      return {
        ...b,
        available: available.toFixed(4),
        costValuation: onHand.times(costPrice).toFixed(4),
        isLowStock,
      };
    });

    return { data, meta: buildMeta(total, page, limit) };
  }

  async getVariantBalance(variantId: string, warehouseId: string, actor?: UserPayload) {
    await this.assertWarehouseAccess(actor, warehouseId);
    const balance = await this.prisma.stockBalance.findUnique({
      where: { variantId_warehouseId: { variantId, warehouseId } },
      include: {
        variant: { select: { sku: true, reorderPoint: true } },
        warehouse: { select: { name: true } },
      },
    });
    if (!balance) {
      return {
        variantId,
        warehouseId,
        onHandQty: '0.0000',
        reservedQty: '0.0000',
        repairResvQty: '0.0000',
        onlineResvQty: '0.0000',
        damagedQty: '0.0000',
        available: '0.0000',
        isLowStock: false,
      };
    }
    const available = new Decimal(balance.onHandQty)
      .minus(balance.reservedQty)
      .minus(balance.repairResvQty)
      .minus((balance as { onlineResvQty?: Decimal }).onlineResvQty ?? 0);
    return {
      ...balance,
      available: available.toFixed(4),
      isLowStock: available.lte(balance.variant.reorderPoint),
    };
  }

  // ── Low-stock alerts ──────────────────────────────────────────────────────

  async getLowStockAlerts(warehouseId?: string, page = 1, limit = 50, actor?: UserPayload) {
    const whWhere = await this.warehouseFilter(actor, warehouseId);
    const balances = await this.prisma.stockBalance.findMany({
      where: Object.keys(whWhere).length > 0 ? whWhere : undefined,
      include: {
        variant: {
          select: {
            id: true,
            sku: true,
            costPrice: true,
            costCurrency: true,
            priceCurrency: true,
            reorderPoint: true,
            product: {
              select: {
                id: true,
                name: true,
                category: { select: { name: true } },
                brand: { select: { name: true } },
              },
            },
          },
        },
        warehouse: { select: { id: true, name: true } },
      },
    });

    const lowStock = balances.filter((b) => {
      const available = new Decimal(b.onHandQty)
        .minus(b.reservedQty)
        .minus(b.repairResvQty)
        .minus((b as { onlineResvQty?: Decimal }).onlineResvQty ?? 0);
      return available.lte(b.variant.reorderPoint);
    });

    // Manual pagination on the filtered set
    const total = lowStock.length;
    const paged = lowStock.slice((page - 1) * limit, page * limit).map((b) => {
      const onHand = new Decimal(b.onHandQty);
      const available = onHand
        .minus(b.reservedQty)
        .minus(b.repairResvQty)
        .minus((b as { onlineResvQty?: Decimal }).onlineResvQty ?? 0);
      const costPrice = new Decimal(String(b.variant.costPrice ?? '0'));
      return {
        ...b,
        available: available.toFixed(4),
        costValuation: onHand.times(costPrice).toFixed(4),
        isLowStock: true,
        isOutOfStock: available.lte(0),
      };
    });

    return { data: paged, meta: buildMeta(total, page, limit) };
  }

  // ── Stock movement ledger ─────────────────────────────────────────────────

  async getMovements(filter: StockMovementFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const toDate = filter.to
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(filter.to) ? `${filter.to}T23:59:59.999Z` : filter.to)
      : undefined;

    const whWhere = await this.warehouseFilter(actor, filter.warehouseId);
    const where = {
      ...(filter.variantId ? { variantId: filter.variantId } : {}),
      ...whWhere,
      ...(filter.movementType ? { movementType: filter.movementType as never } : {}),
      ...(filter.from || toDate
        ? {
            createdAt: {
              ...(filter.from ? { gte: new Date(filter.from) } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [total, movements] = await this.prisma.$transaction([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          variant: {
            select: {
              sku: true,
              product: { select: { name: true } },
            },
          },
          warehouse: { select: { name: true } },
        },
      }),
    ]);

    return { data: movements, meta: buildMeta(total, page, limit) };
  }

  // ── Stock adjustment ──────────────────────────────────────────────────────

  async createAdjustment(dto: CreateAdjustmentDto, actor: UserPayload) {
    // Validate variant and warehouse exist
    const [variant, warehouse] = await Promise.all([
      this.prisma.productVariant.findUnique({ where: { id: dto.variantId } }),
      this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId } }),
    ]);
    if (!variant) throw new NotFoundException('Variant not found');
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    assertBranchAccess(actor, warehouse.branchId, 'warehouse');

    const qty = new Decimal(dto.quantity);

    const movement = await this.prisma.$transaction(async (tx) => {
      // If reducing, validate inside the transaction to prevent concurrent negative stock
      if (qty.isNegative()) {
        const balance = await tx.stockBalance.findUnique({
          where: {
            variantId_warehouseId: {
              variantId: dto.variantId,
              warehouseId: dto.warehouseId,
            },
          },
        });
        const currentOnHand = balance ? new Decimal(balance.onHandQty) : new Decimal(0);
        if (currentOnHand.plus(qty).isNegative()) {
          throw new BadRequestException(
            `Adjustment would result in negative stock. Current on-hand: ${currentOnHand.toFixed(4)}`,
          );
        }
      }

      // Write movement record (append-only)
      const mv = await tx.stockMovement.create({
        data: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
          movementType: 'ADJUSTMENT',
          quantity: qty.toFixed(4),
          fromState: 'ON_HAND',
          toState: 'ON_HAND',
          sourceType: 'ADJUSTMENT',
          actorId: actor.sub,
          actorEmail: actor.email,
          reasonCode: dto.reasonCode,
          notes: dto.notes,
        },
      });

      // Upsert the balance summary
      await tx.stockBalance.upsert({
        where: {
          variantId_warehouseId: {
            variantId: dto.variantId,
            warehouseId: dto.warehouseId,
          },
        },
        create: {
          variantId: dto.variantId,
          warehouseId: dto.warehouseId,
          onHandQty: qty.isPositive() ? qty.toFixed(4) : '0.0000',
        },
        update: {
          onHandQty: {
            increment: qty.toNumber(),
          },
        },
      });

      return mv;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_ADJUSTMENT',
      entityType: 'stockMovement',
      entityId: movement.id,
      afterData: {
        variantId: dto.variantId,
        warehouseId: dto.warehouseId,
        quantity: dto.quantity,
        reasonCode: dto.reasonCode,
      },
    });

    return movement;
  }

  // ── Stock counts ──────────────────────────────────────────────────────────

  async startStockCount(dto: StartStockCountDto, actor: UserPayload) {
    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: dto.warehouseId },
    });
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    assertBranchAccess(actor, warehouse.branchId, 'warehouse');

    // Check no active or pending-approval count for this warehouse
    const active = await this.prisma.stockCount.findFirst({
      where: {
        warehouseId: dto.warehouseId,
        status: { in: ['IN_PROGRESS', 'PENDING_APPROVAL'] },
      },
    });
    if (active) {
      throw new ConflictException(
        'There is already an active stock count for this warehouse — complete or reject it first',
      );
    }

    // Snapshot expected quantities from current stock_balances
    const balances = await this.prisma.stockBalance.findMany({
      where: { warehouseId: dto.warehouseId },
      select: { variantId: true, onHandQty: true },
    });

    const count = await this.prisma.$transaction(async (tx) => {
      const sc = await tx.stockCount.create({
        data: {
          warehouseId: dto.warehouseId,
          status: 'IN_PROGRESS',
          startedById: actor.sub,
          notes: dto.notes,
        },
      });

      if (balances.length > 0) {
        await tx.stockCountItem.createMany({
          data: balances.map((b) => ({
            stockCountId: sc.id,
            variantId: b.variantId,
            expectedQty: String(b.onHandQty),
            countedQty: '0.0000',
            varianceQty: String(new Decimal(b.onHandQty).negated().toFixed(4)),
          })),
        });
      }

      return sc;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_COUNT_STARTED',
      entityType: 'stockCount',
      entityId: count.id,
      afterData: { warehouseId: dto.warehouseId, itemCount: balances.length },
    });

    return count;
  }

  async getStockCount(id: string, actor?: UserPayload) {
    const count = await this.prisma.stockCount.findUnique({
      where: { id },
      include: {
        items: {
          select: {
            id: true,
            variantId: true,
            expectedQty: true,
            countedQty: true,
            varianceQty: true,
            movementId: true,
          },
          orderBy: { variantId: 'asc' },
        },
        warehouse: { select: { id: true, name: true, branchId: true } },
      },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    assertBranchAccess(actor, count.warehouse?.branchId, 'stock count');

    const variantIds = [...new Set(count.items.map((i) => i.variantId))];
    const variants = variantIds.length
      ? await this.prisma.productVariant.findMany({
          where: { id: { in: variantIds } },
          select: {
            id: true,
            sku: true,
            product: { select: { name: true } },
          },
        })
      : [];
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    return {
      ...count,
      items: count.items.map((item) => ({
        ...item,
        variant: variantMap.get(item.variantId) ?? null,
      })),
    };
  }

  async listStockCounts(warehouseId?: string, page = 1, limit = 20, actor?: UserPayload) {
    const where = await this.warehouseFilter(actor, warehouseId);
    const [total, counts] = await this.prisma.$transaction([
      this.prisma.stockCount.count({ where }),
      this.prisma.stockCount.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          warehouse: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);
    return { data: counts, meta: buildMeta(total, page, limit) };
  }

  async updateCountItems(id: string, dto: SubmitCountItemsDto, actor: UserPayload) {
    const count = await this.prisma.stockCount.findUnique({
      where: { id },
      include: { warehouse: { select: { branchId: true } } },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    assertBranchAccess(actor, count.warehouse?.branchId, 'stock count');
    if (count.status !== 'IN_PROGRESS') {
      throw new BadRequestException('Only in-progress counts can be updated');
    }

    // Update each counted quantity and recalculate variance
    await this.prisma.$transaction(
      dto.items.map((item) => {
        return this.prisma.stockCountItem.updateMany({
          where: { stockCountId: id, variantId: item.variantId },
          data: {
            countedQty: item.countedQty,
            // varianceQty is re-derived: countedQty - expectedQty
            // Cannot use a computed expression in Prisma updateMany data directly;
            // we update countedQty only and derive variance at approval time.
          },
        });
      }),
    );

    return { id, updated: dto.items.length };
  }

  async submitCount(id: string, actor: UserPayload) {
    const count = await this.prisma.stockCount.findUnique({
      where: { id },
      include: { warehouse: { select: { branchId: true } } },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    assertBranchAccess(actor, count.warehouse?.branchId, 'stock count');
    if (count.status !== 'IN_PROGRESS') {
      throw new BadRequestException('Count is not in progress');
    }

    // Recompute variances now that counted quantities are set
    const items = await this.prisma.stockCountItem.findMany({
      where: { stockCountId: id },
    });

    await this.prisma.$transaction(
      items.map((item) => {
        const variance = new Decimal(item.countedQty)
          .minus(item.expectedQty)
          .toFixed(4);
        return this.prisma.stockCountItem.update({
          where: { id: item.id },
          data: { varianceQty: variance },
        });
      }),
    );

    await this.prisma.stockCount.update({
      where: { id },
      data: { status: 'PENDING_APPROVAL' },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_COUNT_SUBMITTED',
      entityType: 'stockCount',
      entityId: id,
      afterData: { status: 'PENDING_APPROVAL' },
    });

    return { id, status: 'PENDING_APPROVAL' };
  }

  async approveCount(id: string, actor: UserPayload) {
    const count = await this.prisma.stockCount.findUnique({
      where: { id },
      include: { items: true, warehouse: { select: { branchId: true } } },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    assertBranchAccess(actor, count.warehouse?.branchId, 'stock count');
    if (count.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Count is not pending approval');
    }

    // Apply COUNT_ADJUSTMENT movements for every item with a non-zero variance
    const nonZeroItems = count.items.filter(
      (i) => !new Decimal(i.varianceQty).isZero(),
    );

    await this.prisma.$transaction(async (tx) => {
      // Atomically claim the count so concurrent approvals cannot double-post movements
      const claimed = await tx.stockCount.updateMany({
        where: { id, status: 'PENDING_APPROVAL' },
        data: {
          status: 'APPROVED',
          approvedById: actor.sub,
          completedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Count has already been processed');
      }

      for (const item of nonZeroItems) {
        // Write movement
        const mv = await tx.stockMovement.create({
          data: {
            variantId: item.variantId,
            warehouseId: count.warehouseId,
            movementType: 'COUNT_ADJUSTMENT',
            quantity: item.varianceQty,
            fromState: 'ON_HAND',
            toState: 'ON_HAND',
            sourceType: 'COUNT',
            sourceId: id,
            actorId: actor.sub,
            actorEmail: actor.email,
            reasonCode: 'STOCK_COUNT',
          },
        });

        // Update balance
        await tx.stockBalance.upsert({
          where: {
            variantId_warehouseId: {
              variantId: item.variantId,
              warehouseId: count.warehouseId,
            },
          },
          create: {
            variantId: item.variantId,
            warehouseId: count.warehouseId,
            onHandQty: new Decimal(item.varianceQty).isPositive()
              ? item.varianceQty
              : '0.0000',
          },
          update: { onHandQty: { increment: new Decimal(item.varianceQty).toNumber() } },
        });

        // Link movement to the count item
        await tx.stockCountItem.update({
          where: { id: item.id },
          data: { movementId: mv.id },
        });
      }
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_COUNT_APPROVED',
      entityType: 'stockCount',
      entityId: id,
      afterData: { adjustedItems: nonZeroItems.length },
    });

    return { id, status: 'APPROVED', adjustedItems: nonZeroItems.length };
  }

  async rejectCount(id: string, actor: UserPayload) {
    const count = await this.prisma.stockCount.findUnique({
      where: { id },
      include: { warehouse: { select: { branchId: true } } },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    assertBranchAccess(actor, count.warehouse?.branchId, 'stock count');
    if (count.status === 'APPROVED') {
      throw new BadRequestException('Approved counts cannot be rejected');
    }

    await this.prisma.stockCount.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_COUNT_REJECTED',
      entityType: 'stockCount',
      entityId: id,
    });

    return { id, status: 'REJECTED' };
  }

  // ── Stock Transfers (DRAFT -> CONFIRMED -> DISPATCHED -> RECEIVED | CANCELLED) ──

  async listTransfers(
    warehouseId?: string,
    status?: string,
    page = 1,
    limit = 20,
    actor?: UserPayload,
  ) {
    const scopedBranch = branchIdWhere(actor);
    if (warehouseId && actor && !actor.isGlobalScope) {
      await this.assertWarehouseAccess(actor, warehouseId);
    }
    const branchFilter = scopedBranch.branchId
      ? {
          OR: [
            { fromWarehouse: { branchId: scopedBranch.branchId } },
            { toWarehouse: { branchId: scopedBranch.branchId } },
          ],
        }
      : {};
    const warehouseFilter = warehouseId
      ? { OR: [{ fromWarehouseId: warehouseId }, { toWarehouseId: warehouseId }] }
      : {};
    const where = {
      ...(status ? { status: status as never } : {}),
      ...(Object.keys(branchFilter).length && Object.keys(warehouseFilter).length
        ? { AND: [branchFilter, warehouseFilter] }
        : { ...branchFilter, ...warehouseFilter }),
    };
    const [total, transfers] = await this.prisma.$transaction([
      this.prisma.stockTransfer.count({ where }),
      this.prisma.stockTransfer.findMany({
        where,
        orderBy: { requestedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          fromWarehouse: { select: { id: true, name: true, branch: { select: { name: true } } } },
          toWarehouse: { select: { id: true, name: true, branch: { select: { name: true } } } },
          items: true,
          _count: { select: { items: true } },
        },
      }),
    ]);
    return { data: transfers, meta: buildMeta(total, page, limit) };
  }

  async getTransfer(id: string, actor?: UserPayload) {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: {
        fromWarehouse: { select: { id: true, name: true, branchId: true, branch: { select: { name: true } } } },
        toWarehouse: { select: { id: true, name: true, branchId: true, branch: { select: { name: true } } } },
        items: true,
      },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');
    if (actor && !actor.isGlobalScope) {
      const allowed = getAuthorizedBranchIds(actor);
      if (
        !allowed.includes(transfer.fromWarehouse.branchId) &&
        !allowed.includes(transfer.toWarehouse.branchId)
      ) {
        assertBranchAccess(actor, transfer.fromWarehouse.branchId, 'stock transfer');
      }
    }
    const variantIds = [...new Set(transfer.items.map((i) => i.variantId))];
    const variants =
      variantIds.length > 0
        ? await this.prisma.productVariant.findMany({
            where: { id: { in: variantIds } },
            select: { id: true, sku: true, product: { select: { name: true } } },
          })
        : [];
    const variantMap = new Map(variants.map((v) => [v.id, v]));
    return {
      ...transfer,
      items: transfer.items.map((i) => ({ ...i, variant: variantMap.get(i.variantId) ?? null })),
    };
  }

  async createTransfer(dto: CreateStockTransferDto, actor: UserPayload) {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException('Source and destination warehouses must be different');
    }
    const [fromWh, toWh] = await Promise.all([
      this.prisma.warehouse.findUnique({ where: { id: dto.fromWarehouseId } }),
      this.prisma.warehouse.findUnique({ where: { id: dto.toWarehouseId } }),
    ]);
    if (!fromWh || !fromWh.isActive) throw new NotFoundException('Source warehouse not found or inactive');
    if (!toWh || !toWh.isActive) throw new NotFoundException('Destination warehouse not found or inactive');
    assertBranchAccess(actor, fromWh.branchId, 'source warehouse');

    const variantIds = dto.items.map((i) => i.variantId);
    if (new Set(variantIds).size !== variantIds.length) {
      throw new BadRequestException('Duplicate variant entries in transfer are not allowed');
    }
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      select: { id: true },
    });
    if (variants.length !== variantIds.length) {
      throw new NotFoundException('One or more variants were not found or are inactive');
    }

    for (const item of dto.items) {
      if (new Decimal(item.requestedQty).lte(0)) {
        throw new BadRequestException('Requested transfer quantity must be greater than zero');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const tr = await tx.stockTransfer.create({
        data: {
          fromWarehouseId: dto.fromWarehouseId,
          toWarehouseId: dto.toWarehouseId,
          status: 'DRAFT',
          requestedById: actor.sub,
          notes: dto.notes ?? null,
        },
      });
      await tx.stockTransferItem.createMany({
        data: dto.items.map((i) => ({
          transferId: tr.id,
          variantId: i.variantId,
          requestedQty: new Decimal(i.requestedQty).toFixed(4),
        })),
      });
      return tr;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_TRANSFER_CREATED',
      entityType: 'stockTransfer',
      entityId: created.id,
      afterData: {
        fromWarehouseId: dto.fromWarehouseId,
        toWarehouseId: dto.toWarehouseId,
        itemCount: dto.items.length,
      },
    });

    return this.getTransfer(created.id);
  }

  async confirmTransfer(id: string, actor: UserPayload) {
    if (actor && !actor.isGlobalScope) {
      const tr = await this.prisma.stockTransfer.findUnique({
        where: { id },
        include: { fromWarehouse: { select: { branchId: true } } },
      });
      if (!tr) throw new NotFoundException('Stock transfer not found');
      assertBranchAccess(actor, tr.fromWarehouse?.branchId, 'stock transfer');
    }
    const res = await this.prisma.stockTransfer.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'CONFIRMED' },
    });
    if (res.count === 0) {
      const existing = await this.prisma.stockTransfer.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Stock transfer not found');
      throw new BadRequestException(`Cannot confirm transfer in status: ${existing.status}`);
    }
    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_TRANSFER_CONFIRMED',
      entityType: 'stockTransfer',
      entityId: id,
    });
    return { id, status: 'CONFIRMED' };
  }

  async dispatchTransfer(id: string, dto: DispatchStockTransferDto, actor: UserPayload) {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true, fromWarehouse: { select: { branchId: true } } },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');
    assertBranchAccess(actor, transfer.fromWarehouse?.branchId, 'stock transfer');
    if (transfer.status !== 'CONFIRMED') {
      throw new BadRequestException(`Only confirmed transfers can be dispatched. Current: ${transfer.status}`);
    }

    const overrideMap = new Map(
      (dto.items ?? []).map((i) => [i.variantId, new Decimal(i.dispatchedQty)]),
    );

    await this.prisma.$transaction(
      async (tx) => {
        // Atomic state transition guard prevents concurrent double-dispatch
        const transitioned = await tx.stockTransfer.updateMany({
          where: { id, status: 'CONFIRMED' },
          data: {
            status: 'DISPATCHED',
            dispatchedById: actor.sub,
            dispatchedAt: new Date(),
            ...(dto.notes ? { notes: dto.notes } : {}),
          },
        });
        if (transitioned.count === 0) {
          throw new ConflictException('Transfer was already dispatched or modified');
        }

        const sortedItems = [...transfer.items].sort((a, b) =>
          a.variantId.localeCompare(b.variantId),
        );
        for (const item of sortedItems) {
          const qty = overrideMap.get(item.variantId) ?? new Decimal(String(item.requestedQty));
          if (qty.lte(0)) {
            throw new BadRequestException(`Dispatched quantity must be positive for variant ${item.variantId}`);
          }
          if (qty.gt(new Decimal(String(item.requestedQty)))) {
            throw new BadRequestException(
              `Dispatched quantity ${qty.toFixed(4)} exceeds requested ${String(item.requestedQty)} for variant ${item.variantId}`,
            );
          }

          const available = await availableToSellForUpdate(
            tx as never,
            item.variantId,
            transfer.fromWarehouseId,
          );
          if (available.lt(qty)) {
            throw new BadRequestException(
              `Insufficient stock in source warehouse for variant ${item.variantId}: available ${available.toFixed(4)}, requested ${qty.toFixed(4)}`,
            );
          }

          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: transfer.fromWarehouseId,
              movementType: 'TRANSFER_OUT',
              quantity: qty.negated().toFixed(4),
              fromState: 'ON_HAND',
              toState: 'IN_TRANSIT',
              sourceType: 'TRANSFER',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
              notes: dto.notes ?? `Dispatched to warehouse ${transfer.toWarehouseId}`,
            },
          });

          await applyStockDelta(tx as never, item.variantId, transfer.fromWarehouseId, {
            onHandQty: qty.negated().toNumber(),
          });
          await applyStockDelta(tx as never, item.variantId, transfer.toWarehouseId, {
            inTransitQty: qty.toNumber(),
          });

          await tx.stockTransferItem.update({
            where: { id: item.id },
            data: { dispatchedQty: qty.toFixed(4) },
          });
        }
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_TRANSFER_DISPATCHED',
      entityType: 'stockTransfer',
      entityId: id,
    });
    return this.getTransfer(id);
  }

  async receiveTransfer(id: string, dto: ReceiveStockTransferDto, actor: UserPayload) {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true, toWarehouse: { select: { branchId: true } } },
    });
    if (!transfer) throw new NotFoundException('Stock transfer not found');
    assertBranchAccess(actor, transfer.toWarehouse?.branchId, 'stock transfer');
    if (transfer.status !== 'DISPATCHED') {
      throw new BadRequestException(`Only dispatched transfers can be received. Current: ${transfer.status}`);
    }

    const receivedMap = new Map(dto.items.map((i) => [i.variantId, i]));

    await this.prisma.$transaction(
      async (tx) => {
        const transitioned = await tx.stockTransfer.updateMany({
          where: { id, status: 'DISPATCHED' },
          data: {
            status: 'RECEIVED',
            receivedById: actor.sub,
            receivedAt: new Date(),
            ...(dto.notes ? { notes: dto.notes } : {}),
          },
        });
        if (transitioned.count === 0) {
          throw new ConflictException('Transfer was already received or modified');
        }

        for (const item of transfer.items) {
          const entry = receivedMap.get(item.variantId);
          if (!entry) {
            throw new BadRequestException(`Missing receipt entry for variant ${item.variantId}`);
          }
          const dispatched = new Decimal(String(item.dispatchedQty ?? item.requestedQty));
          const received = new Decimal(entry.receivedQty);
          if (received.lt(0) || received.gt(dispatched)) {
            throw new BadRequestException(
              `Received quantity ${received.toFixed(4)} must be between 0 and dispatched ${dispatched.toFixed(4)} for variant ${item.variantId}`,
            );
          }
          const shortage = dispatched.minus(received);

          if (received.gt(0)) {
            await tx.stockMovement.create({
              data: {
                variantId: item.variantId,
                warehouseId: transfer.toWarehouseId,
                movementType: 'TRANSFER_IN',
                quantity: received.toFixed(4),
                fromState: 'IN_TRANSIT',
                toState: 'ON_HAND',
                sourceType: 'TRANSFER',
                sourceId: id,
                actorId: actor.sub,
                actorEmail: actor.email,
                notes: entry.discrepancyNotes ?? `Received from warehouse ${transfer.fromWarehouseId}`,
              },
            });
          }

          if (shortage.gt(0)) {
            // Preserve exact stock conservation: route unreceived variance from IN_TRANSIT to QUARANTINE
            await tx.stockMovement.create({
              data: {
                variantId: item.variantId,
                warehouseId: transfer.toWarehouseId,
                movementType: 'DAMAGE_RECLASSIFY',
                quantity: shortage.toFixed(4),
                fromState: 'IN_TRANSIT',
                toState: 'QUARANTINE',
                sourceType: 'TRANSFER',
                sourceId: id,
                actorId: actor.sub,
                actorEmail: actor.email,
                reasonCode: 'TRANSFER_SHORTAGE',
                notes: entry.discrepancyNotes ?? `Shortage of ${shortage.toFixed(4)} recorded on transfer receipt`,
              },
            });
          }

          await applyStockDelta(tx as never, item.variantId, transfer.toWarehouseId, {
            inTransitQty: dispatched.negated().toNumber(),
            ...(received.gt(0) ? { onHandQty: received.toNumber() } : {}),
            ...(shortage.gt(0) ? { quarantineQty: shortage.toNumber() } : {}),
          });

          await tx.stockTransferItem.update({
            where: { id: item.id },
            data: {
              receivedQty: received.toFixed(4),
              discrepancyNotes: entry.discrepancyNotes ?? null,
            },
          });
        }
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_TRANSFER_RECEIVED',
      entityType: 'stockTransfer',
      entityId: id,
    });
    return this.getTransfer(id);
  }

  async cancelTransfer(id: string, actor: UserPayload) {
    if (actor && !actor.isGlobalScope) {
      const tr = await this.prisma.stockTransfer.findUnique({
        where: { id },
        include: { fromWarehouse: { select: { branchId: true } } },
      });
      if (!tr) throw new NotFoundException('Stock transfer not found');
      assertBranchAccess(actor, tr.fromWarehouse?.branchId, 'stock transfer');
    }
    const res = await this.prisma.stockTransfer.updateMany({
      where: { id, status: { in: ['DRAFT', 'CONFIRMED'] } },
      data: { status: 'CANCELLED' },
    });
    if (res.count === 0) {
      const existing = await this.prisma.stockTransfer.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Stock transfer not found');
      throw new BadRequestException(`Cannot cancel transfer in status: ${existing.status}`);
    }
    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'STOCK_TRANSFER_CANCELLED',
      entityType: 'stockTransfer',
      entityId: id,
    });
    return { id, status: 'CANCELLED' };
  }
}

