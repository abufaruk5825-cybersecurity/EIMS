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
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import { CreateSaleDto, VoidSaleDto, CreateReturnDto } from './dto/sale.dto';
import {
  nextRef,
  availableToSellForUpdate,
  applyStockDelta,
} from '../../common/utils/sequence.util';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Create a retail sale (atomic) ─────────────────────────────────────────

  async create(dto: CreateSaleDto, actor: UserPayload) {
    // Pre-validate all variants exist and are active
    const variantIds = [...new Set(dto.items.map((i) => i.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      include: {
        product: { select: { name: true } },
        barcodes: { where: { isPrimary: true }, select: { barcode: true } },
      },
    });

    if (variants.length !== variantIds.length) {
      const found = new Set(variants.map((v) => v.id));
      const missing = variantIds.filter((id) => !found.has(id));
      throw new NotFoundException(`Variant(s) not found: ${missing.join(', ')}`);
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));

    const sale = await this.prisma.$transaction(
      async (tx) => {
        // --- Generate receipt number ------------------------------------------
        const receiptNumber = await nextRef(
          tx as never,
          'seq_retail_receipt',
          'RET',
        );

        // --- Per-line validation and stock lock ---------------------------------
        let subtotal = new Decimal(0);
        let discountTotal = new Decimal(0);

        const lineData: Array<{
          variantId: string;
          productNameSnapshot: string;
          skuSnapshot: string;
          quantity: Decimal;
          unitPriceSnapshot: Decimal;
          discountPct: Decimal;
          taxPct: Decimal;
          lineTotal: Decimal;
        }> = [];

        for (const item of dto.items) {
          const variant = variantMap.get(item.variantId)!;
          const qty = new Decimal(item.quantity);

          if (qty.lte(0)) {
            throw new BadRequestException(
              `Quantity for SKU ${variant.sku} must be positive`,
            );
          }

          // Check availability with row-level lock
          const available = await availableToSellForUpdate(
            tx as never,
            item.variantId,
            dto.warehouseId,
          );

          if (available.lt(qty)) {
            throw new BadRequestException(
              `Insufficient stock for ${variant.sku}: available ${available.toFixed(4)}, requested ${qty.toFixed(4)}`,
            );
          }

          // Price: use override if provided (caller must have permission), else retail price
          const unitPrice = item.unitPrice
            ? new Decimal(item.unitPrice)
            : new Decimal(String(variant.retailPrice));

          const discountPct = item.discountPct
            ? new Decimal(item.discountPct)
            : new Decimal(0);

          if (discountPct.lt(0) || discountPct.gt(100)) {
            throw new BadRequestException(
              `Invalid discount ${discountPct} for SKU ${variant.sku}`,
            );
          }

          const taxPct = new Decimal(0); // Tax: TBD after OD-001 — stored as 0 until configured

          const lineSubtotal = qty.times(unitPrice);
          const lineDiscount = lineSubtotal.times(discountPct.div(100));
          const lineAfterDiscount = lineSubtotal.minus(lineDiscount);
          const lineTax = lineAfterDiscount.times(taxPct.div(100));
          const lineTotal = lineAfterDiscount.plus(lineTax);

          subtotal = subtotal.plus(lineSubtotal);
          discountTotal = discountTotal.plus(lineDiscount);

          lineData.push({
            variantId: item.variantId,
            productNameSnapshot: variant.product.name,
            skuSnapshot: variant.sku,
            quantity: qty,
            unitPriceSnapshot: unitPrice,
            discountPct,
            taxPct,
            lineTotal,
          });
        }

        const taxTotal = new Decimal(0);
        const total = subtotal.minus(discountTotal).plus(taxTotal);

        // --- Validate payment total covers the sale total ----------------------
        const paidTotal = dto.payments.reduce(
          (sum, p) => sum.plus(new Decimal(p.amount)),
          new Decimal(0),
        );

        if (paidTotal.lt(total)) {
          throw new BadRequestException(
            `Payment total ${paidTotal.toFixed(4)} is less than sale total ${total.toFixed(4)}`,
          );
        }

        // --- Write sale header -------------------------------------------------
        const sale = await tx.sale.create({
          data: {
            customerId: dto.customerId ?? null,
            branchId: dto.branchId,
            cashierId: actor.sub,
            status: 'COMPLETED',
            receiptNumber,
            subtotal: subtotal.toFixed(4),
            discountTotal: discountTotal.toFixed(4),
            taxTotal: taxTotal.toFixed(4),
            total: total.toFixed(4),
            notes: dto.notes,
          },
        });

        // --- Write sale items --------------------------------------------------
        await tx.saleItem.createMany({
          data: lineData.map((l) => ({
            saleId: sale.id,
            variantId: l.variantId,
            productNameSnapshot: l.productNameSnapshot,
            skuSnapshot: l.skuSnapshot,
            quantity: l.quantity.toFixed(4),
            unitPriceSnapshot: l.unitPriceSnapshot.toFixed(4),
            discountPct: l.discountPct.toFixed(2),
            taxPct: l.taxPct.toFixed(2),
            lineTotal: l.lineTotal.toFixed(4),
          })),
        });

        // --- Write payments ---------------------------------------------------
        await tx.salePayment.createMany({
          data: dto.payments.map((p) => ({
            saleId: sale.id,
            method: p.method as never,
            amount: new Decimal(p.amount).toFixed(4),
            reference: p.reference ?? null,
          })),
        });

        // --- Deduct stock and write movements ---------------------------------
        for (const l of lineData) {
          await tx.stockMovement.create({
            data: {
              variantId: l.variantId,
              warehouseId: dto.warehouseId,
              movementType: 'RETAIL_SALE',
              quantity: l.quantity.negated().toFixed(4),
              fromState: 'ON_HAND',
              toState: 'ON_HAND',
              sourceType: 'SALE',
              sourceId: sale.id,
              actorId: actor.sub,
              actorEmail: actor.email,
            },
          });

          await applyStockDelta(tx as never, l.variantId, dto.warehouseId, {
            onHandQty: l.quantity.negated().toNumber(),
          });
        }

        return sale;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SALE_CREATED',
      entityType: 'sale',
      entityId: sale.id,
      afterData: { receiptNumber: sale.receiptNumber, total: String(sale.total) },
    });

    return this.findOne(sale.id);
  }

  // ── List sales ────────────────────────────────────────────────────────────

  async findAll(
    pagination: PaginationDto,
    branchId?: string,
    customerId?: string,
    from?: string,
    to?: string,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...(branchId ? { branchId } : {}),
      ...(customerId ? { customerId } : {}),
      ...(from || to
        ? {
            completedAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
      status: { not: 'VOIDED' as const },
    };

    const [total, sales] = await this.prisma.$transaction([
      this.prisma.sale.count({ where }),
      this.prisma.sale.findMany({
        where,
        orderBy: { completedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          receiptNumber: true,
          status: true,
          subtotal: true,
          discountTotal: true,
          total: true,
          completedAt: true,
          customer: { select: { id: true, name: true } },
          cashier: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    return { data: sales, meta: buildMeta(total, page, limit) };
  }

  async findOne(id: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        returns: { include: { items: true } },
        customer: { select: { id: true, name: true, phone: true } },
        cashier: { select: { id: true, firstName: true, lastName: true } },
        branch: { select: { id: true, name: true } },
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    return sale;
  }

  // ── Void a sale -----------------------------------------------------------

  async void(id: string, dto: VoidSaleDto, actor: UserPayload) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!sale) throw new NotFoundException('Sale not found');
    if (sale.status === 'VOIDED') {
      throw new ConflictException('Sale is already voided');
    }

    // Find the warehouse from the first movement
    const movement = await this.prisma.stockMovement.findFirst({
      where: { sourceType: 'SALE', sourceId: id },
      select: { warehouseId: true },
    });

    if (!movement) {
      throw new BadRequestException('Cannot void: stock movements not found');
    }

    const { warehouseId } = movement;

    await this.prisma.$transaction(
      async (tx) => {
        await tx.sale.update({
          where: { id },
          data: {
            status: 'VOIDED',
            voidedAt: new Date(),
            voidedById: actor.sub,
          },
        });

        // Reverse stock movements
        for (const item of sale.items) {
          const qty = new Decimal(String(item.quantity));

          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId,
              movementType: 'RETAIL_RETURN',
              quantity: qty.toFixed(4), // positive = return to stock
              fromState: 'ON_HAND',
              toState: 'ON_HAND',
              sourceType: 'SALE_VOID',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
              reasonCode: 'VOID',
              notes: dto.reason,
            },
          });

          await applyStockDelta(tx as never, item.variantId, warehouseId, {
            onHandQty: qty.toNumber(),
          });
        }
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SALE_VOIDED',
      entityType: 'sale',
      entityId: id,
      afterData: { reason: dto.reason },
    });

    return { id, status: 'VOIDED' };
  }

  // ── Process a retail return -----------------------------------------------

  async createReturn(dto: CreateReturnDto, actor: UserPayload) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: dto.saleId },
      include: { items: true },
    });

    if (!sale) throw new NotFoundException('Original sale not found');
    if (sale.status === 'VOIDED') {
      throw new BadRequestException('Cannot return items from a voided sale');
    }

    // Build a map of original sale quantities per variant
    const saleQtyMap = new Map<string, Decimal>();
    for (const si of sale.items) {
      const existing = saleQtyMap.get(si.variantId) ?? new Decimal(0);
      saleQtyMap.set(si.variantId, existing.plus(String(si.quantity)));
    }

    // Find warehouse from stock movements
    const movement = await this.prisma.stockMovement.findFirst({
      where: { sourceType: 'SALE', sourceId: sale.id },
      select: { warehouseId: true },
    });

    if (!movement) {
      throw new BadRequestException('Cannot determine warehouse for this sale');
    }

    const { warehouseId } = movement;

    let refundAmount = new Decimal(0);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const saleReturn = await tx.saleReturn.create({
          data: {
            saleId: dto.saleId,
            returnedById: actor.sub,
            reason: dto.reason,
            refundMethod: dto.refundMethod ?? null,
            refundAmount: '0', // updated below
          },
        });

        for (const ri of dto.items) {
          const qty = new Decimal(ri.quantity);
          const originalQty = saleQtyMap.get(ri.variantId);

          if (!originalQty) {
            throw new BadRequestException(
              `Variant ${ri.variantId} was not in the original sale`,
            );
          }

          if (qty.gt(originalQty)) {
            throw new BadRequestException(
              `Return quantity ${qty} exceeds original sale quantity ${originalQty} for variant ${ri.variantId}`,
            );
          }

          // Find the unit price from the original sale item
          const saleItem = sale.items.find((si) => si.variantId === ri.variantId);
          if (saleItem) {
            const lineRefund = qty
              .times(String(saleItem.unitPriceSnapshot))
              .times(
                new Decimal(1).minus(
                  new Decimal(String(saleItem.discountPct)).div(100),
                ),
              );
            refundAmount = refundAmount.plus(lineRefund);
          }

          // Map condition to movement type
          const movementType =
            ri.condition === 'RESALEABLE' ? 'RETAIL_RETURN' : 'RETAIL_RETURN_DAMAGED';

          const destinationState =
            ri.condition === 'RESALEABLE'
              ? 'ON_HAND'
              : ri.condition === 'DAMAGED'
                ? 'DAMAGED'
                : 'QUARANTINE';

          await tx.saleReturnItem.create({
            data: {
              returnId: saleReturn.id,
              variantId: ri.variantId,
              quantity: qty.toFixed(4),
              condition: ri.condition as never,
              destinationState: destinationState as never,
            },
          });

          await tx.stockMovement.create({
            data: {
              variantId: ri.variantId,
              warehouseId,
              movementType: movementType as never,
              quantity: qty.toFixed(4),
              fromState: 'ON_HAND',
              toState: destinationState as never,
              sourceType: 'RETURN',
              sourceId: saleReturn.id,
              actorId: actor.sub,
              actorEmail: actor.email,
              reasonCode: 'RETAIL_RETURN',
            },
          });

          if (ri.condition === 'RESALEABLE') {
            await applyStockDelta(tx as never, ri.variantId, warehouseId, {
              onHandQty: qty.toNumber(),
            });
          } else if (ri.condition === 'DAMAGED') {
            await applyStockDelta(tx as never, ri.variantId, warehouseId, {
              damagedQty: qty.toNumber(),
            });
          }
        }

        // Update refund amount
        await tx.saleReturn.update({
          where: { id: saleReturn.id },
          data: { refundAmount: refundAmount.toFixed(4) },
        });

        return saleReturn;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SALE_RETURN_CREATED',
      entityType: 'saleReturn',
      entityId: result.id,
      afterData: {
        saleId: dto.saleId,
        refundAmount: refundAmount.toFixed(4),
      },
    });

    return result;
  }

  // ── List returns ──────────────────────────────────────────────────────────

  async findAllReturns(saleId?: string, branchId?: string, page = 1, limit = 20) {
    const where = {
      ...(saleId ? { saleId } : {}),
      ...(branchId ? { sale: { branchId } } : {}),
    };

    const [total, returns] = await this.prisma.$transaction([
      this.prisma.saleReturn.count({ where }),
      this.prisma.saleReturn.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: true,
          sale: { select: { receiptNumber: true } },
        },
      }),
    ]);

    return { data: returns, meta: buildMeta(total, page, limit) };
  }
}
