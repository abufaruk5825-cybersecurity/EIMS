import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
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

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Stock balances ────────────────────────────────────────────────────────

  async getStockBalances(
    warehouseId?: string,
    categoryId?: string,
    page = 1,
    limit = 50,
  ) {
    const where = {
      ...(warehouseId ? { warehouseId } : {}),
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

    // Annotate with available-to-sell and low-stock flag
    const data = balances.map((b) => {
      const available = new Decimal(b.onHandQty)
        .minus(b.reservedQty)
        .minus(b.repairResvQty);
      const isLowStock = available.lte(b.variant.reorderPoint);
      return { ...b, available: available.toFixed(4), isLowStock };
    });

    return { data, meta: buildMeta(total, page, limit) };
  }

  async getVariantBalance(variantId: string, warehouseId: string) {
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
        damagedQty: '0.0000',
        available: '0.0000',
        isLowStock: false,
      };
    }
    const available = new Decimal(balance.onHandQty)
      .minus(balance.reservedQty)
      .minus(balance.repairResvQty);
    return {
      ...balance,
      available: available.toFixed(4),
      isLowStock: available.lte(balance.variant.reorderPoint),
    };
  }

  // ── Low-stock alerts ──────────────────────────────────────────────────────

  async getLowStockAlerts(warehouseId?: string, page = 1, limit = 50) {
    const balances = await this.prisma.stockBalance.findMany({
      where: warehouseId ? { warehouseId } : undefined,
      include: {
        variant: {
          select: {
            id: true,
            sku: true,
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
        .minus(b.repairResvQty);
      return available.lte(b.variant.reorderPoint);
    });

    // Manual pagination on the filtered set
    const total = lowStock.length;
    const paged = lowStock.slice((page - 1) * limit, page * limit).map((b) => {
      const available = new Decimal(b.onHandQty)
        .minus(b.reservedQty)
        .minus(b.repairResvQty);
      return {
        ...b,
        available: available.toFixed(4),
        isOutOfStock: available.lte(0),
      };
    });

    return { data: paged, meta: buildMeta(total, page, limit) };
  }

  // ── Stock movement ledger ─────────────────────────────────────────────────

  async getMovements(filter: StockMovementFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      ...(filter.variantId ? { variantId: filter.variantId } : {}),
      ...(filter.warehouseId ? { warehouseId: filter.warehouseId } : {}),
      ...(filter.movementType ? { movementType: filter.movementType as never } : {}),
      ...(filter.from || filter.to
        ? {
            createdAt: {
              ...(filter.from ? { gte: new Date(filter.from) } : {}),
              ...(filter.to ? { lte: new Date(filter.to) } : {}),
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

    const qty = new Decimal(dto.quantity);

    // If reducing, ensure we won't go negative
    if (qty.isNegative()) {
      const balance = await this.prisma.stockBalance.findUnique({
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

    const movement = await this.prisma.$transaction(async (tx) => {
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

    // Check no active count for this warehouse
    const active = await this.prisma.stockCount.findFirst({
      where: { warehouseId: dto.warehouseId, status: 'IN_PROGRESS' },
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

  async getStockCount(id: string) {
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
        warehouse: { select: { id: true, name: true } },
      },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    return count;
  }

  async listStockCounts(warehouseId?: string, page = 1, limit = 20) {
    const where = {
      ...(warehouseId ? { warehouseId } : {}),
    };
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
    const count = await this.prisma.stockCount.findUnique({ where: { id } });
    if (!count) throw new NotFoundException('Stock count not found');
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
    const count = await this.prisma.stockCount.findUnique({ where: { id } });
    if (!count) throw new NotFoundException('Stock count not found');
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
      include: { items: true },
    });
    if (!count) throw new NotFoundException('Stock count not found');
    if (count.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Count is not pending approval');
    }

    // Apply COUNT_ADJUSTMENT movements for every item with a non-zero variance
    const nonZeroItems = count.items.filter(
      (i) => !new Decimal(i.varianceQty).isZero(),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.stockCount.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedById: actor.sub,
          completedAt: new Date(),
        },
      });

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
    const count = await this.prisma.stockCount.findUnique({ where: { id } });
    if (!count) throw new NotFoundException('Stock count not found');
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
}
