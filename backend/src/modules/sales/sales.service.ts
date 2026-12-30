import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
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
import { assertSameCurrency } from '../../common/utils/currency.util';
import { assertBranchAccess, branchIdWhere } from '../../common/utils/branch-scope.util';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Create a retail sale (atomic) ─────────────────────────────────────────

  async create(dto: CreateSaleDto, actor: UserPayload) {
    assertBranchAccess(actor, dto.branchId, 'branch');
    if (actor && !actor.isGlobalScope && dto.warehouseId && this.prisma.warehouse?.findUnique) {
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: dto.warehouseId },
        select: { branchId: true },
      });
      if (!wh) throw new NotFoundException('Warehouse not found');
      assertBranchAccess(actor, wh.branchId, 'warehouse');
    }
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

    // Enforce role-based price and discount override permissions
    const actorPerms = actor.permissions ?? [];
    const canPriceOverride =
      actorPerms.includes('*') || actorPerms.includes('sales:price-override');
    const canDiscountOverride =
      actorPerms.includes('*') || actorPerms.includes('sales:discount-override');

    let discountThreshold = new Decimal(10);
    if (!canDiscountOverride && this.prisma.setting?.findUnique) {
      const setting = await this.prisma.setting.findUnique({
        where: { key: 'discountThreshold' },
      });
      if (setting?.value && !Number.isNaN(Number(setting.value))) {
        discountThreshold = new Decimal(setting.value);
      }
    }

    // Validate explicit payment currencies match the sale currency (when provided)
    const saleCurrency = dto.currency ?? null;
    if (saleCurrency) {
      for (const p of dto.payments) {
        if (p.currency !== undefined) {
          assertSameCurrency(saleCurrency, p.currency, 'retail payment');
        }
      }
    }

    // Prevent mixing distinct currencies (or classified + unclassified) in the same sale cart
    const cartCurrenciesWithoutOverride = new Set<string>();
    for (const item of dto.items) {
      const variant = variantMap.get(item.variantId)!;
      const variantPriceCurrency = (variant as { priceCurrency?: string | null }).priceCurrency ?? null;
      if (item.unitPrice === undefined) {
        cartCurrenciesWithoutOverride.add(variantPriceCurrency ?? 'UNSPECIFIED');
      }
    }
    if (!saleCurrency && cartCurrenciesWithoutOverride.size > 1) {
      throw new BadRequestException(
        `Cannot combine items with different or unclassified price currencies (${[...cartCurrenciesWithoutOverride].join(', ')}) in one sale without specifying a sale currency and explicit unit prices.`,
      );
    }

    for (const item of dto.items) {
      const variant = variantMap.get(item.variantId)!;
      const variantPriceCurrency = (variant as { priceCurrency?: string | null }).priceCurrency ?? null;

      // Never allow an unclassified legacy variant to silently enter a typed currency sale
      if (saleCurrency && !variantPriceCurrency) {
        if (item.unitPrice === undefined) {
          throw new BadRequestException(
            `Unclassified currency for ${variant.sku}: product variant price currency is not set. Classify its price currency in Products before selling in ${saleCurrency}, or provide an explicit ${saleCurrency} unitPrice (requires sales:price-override).`,
          );
        }
        if (!canPriceOverride) {
          throw new ForbiddenException(
            `Selling unclassified variant ${variant.sku} in ${saleCurrency} with an explicit price requires sales:price-override permission`,
          );
        }
      }

      // Cross-currency protection: never copy a USD numeric price into an ETB sale (or vice versa)
      if (saleCurrency && variantPriceCurrency && variantPriceCurrency !== saleCurrency) {
        if (item.unitPrice === undefined) {
          throw new BadRequestException(
            `Currency mismatch for ${variant.sku}: priced in ${variantPriceCurrency}, sale is in ${saleCurrency}. Enter an explicit ${saleCurrency} unitPrice (requires sales:price-override).`,
          );
        }
        if (!canPriceOverride) {
          throw new ForbiddenException(
            `Selling ${variant.sku} (${variantPriceCurrency}) in ${saleCurrency} requires sales:price-override permission`,
          );
        }
      }

      if (item.unitPrice !== undefined) {
        const overridePrice = new Decimal(item.unitPrice);
        const listPrice = new Decimal(String(variant.retailPrice));
        const requiresExplicitPrice = Boolean(
          saleCurrency && (!variantPriceCurrency || variantPriceCurrency !== saleCurrency),
        );
        if (!requiresExplicitPrice && !overridePrice.eq(listPrice) && !canPriceOverride) {
          throw new ForbiddenException(
            `Price override for ${variant.sku} requires the sales:price-override permission`,
          );
        }
      }
      if (item.discountPct !== undefined) {
        const disc = new Decimal(item.discountPct);
        if (disc.gt(discountThreshold) && !canDiscountOverride) {
          throw new ForbiddenException(
            `Discount ${disc.toFixed(2)}% on ${variant.sku} exceeds your role limit of ${discountThreshold.toFixed(2)}% (requires sales:discount-override)`,
          );
        }
      }
    }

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
        const requestedByVariant = new Map<string, Decimal>();

        const lineData: Array<{
          variantId: string;
          productNameSnapshot: string;
          skuSnapshot: string;
          quantity: Decimal;
          unitPriceSnapshot: Decimal;
          unitCostSnapshot: Decimal;
          costCurrency: string | null;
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

          // Track cumulative quantity per variant in case a variant appears twice
          const cumulativeQty = (requestedByVariant.get(item.variantId) ?? new Decimal(0)).plus(qty);
          requestedByVariant.set(item.variantId, cumulativeQty);

          // Check availability with row-level lock
          const available = await availableToSellForUpdate(
            tx as never,
            item.variantId,
            dto.warehouseId,
          );

          if (available.lt(cumulativeQty)) {
            throw new BadRequestException(
              `Insufficient stock for ${variant.sku}: available ${available.toFixed(4)}, requested ${cumulativeQty.toFixed(4)}`,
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
            unitCostSnapshot: new Decimal(String(variant.costPrice)),
            costCurrency: (variant as { costCurrency?: string | null }).costCurrency ?? null,
            discountPct,
            taxPct,
            lineTotal,
          });
        }

        const taxTotal = new Decimal(0);
        const total = subtotal.minus(discountTotal).plus(taxTotal);

        // --- Validate payment total covers the sale total ----------------------
        for (const p of dto.payments) {
          if (new Decimal(p.amount).lt(0)) {
            throw new BadRequestException('Payment amount cannot be negative');
          }
        }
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
            ...(saleCurrency ? { currency: saleCurrency } : {}),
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
            unitCostSnapshot: l.unitCostSnapshot.toFixed(4),
            ...(l.costCurrency ? { costCurrency: l.costCurrency as never } : {}),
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
            ...(saleCurrency ? { currency: saleCurrency } : {}),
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
    actor?: UserPayload,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const toDate = to
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to)
      : undefined;

    const where = {
      ...branchIdWhere(actor, branchId),
      ...(customerId ? { customerId } : {}),
      ...(from || toDate
        ? {
            completedAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(toDate ? { lte: toDate } : {}),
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

  async findOne(id: string, actor?: UserPayload) {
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
    assertBranchAccess(actor, sale.branchId, 'sale');
    return sale;
  }

  // ── Void a sale -----------------------------------------------------------

  async void(id: string, dto: VoidSaleDto, actor: UserPayload) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!sale) throw new NotFoundException('Sale not found');
    assertBranchAccess(actor, sale.branchId, 'sale');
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
        const claimed = await tx.sale.updateMany({
          where: { id, status: { not: 'VOIDED' } },
          data: {
            status: 'VOIDED',
            voidedAt: new Date(),
            voidedById: actor.sub,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException('Sale is already voided');
        }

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
    assertBranchAccess(actor, sale.branchId, 'sale');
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

    // Build a map of previously returned quantities per variant for this sale
    const priorReturns = await this.prisma.saleReturn.findMany({
      where: { saleId: dto.saleId, status: { not: 'REJECTED' } },
      include: { items: true },
    });
    const returnedQtyMap = new Map<string, Decimal>();
    for (const pr of priorReturns) {
      for (const pri of pr.items) {
        const existing = returnedQtyMap.get(pri.variantId) ?? new Decimal(0);
        returnedQtyMap.set(pri.variantId, existing.plus(String(pri.quantity)));
      }
    }

    let refundAmount = new Decimal(0);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const saleCurrency = (sale as { currency?: string | null }).currency ?? null;
        const saleReturn = await tx.saleReturn.create({
          data: {
            saleId: dto.saleId,
            returnedById: actor.sub,
            reason: dto.reason,
            refundMethod: dto.refundMethod ?? null,
            refundAmount: '0', // updated below
            ...(saleCurrency ? { currency: saleCurrency as never } : {}),
          },
        });

        for (const ri of dto.items) {
          const qty = new Decimal(ri.quantity);
          if (qty.lte(0)) {
            throw new BadRequestException(
              `Return quantity must be positive for variant ${ri.variantId}`,
            );
          }

          const originalQty = saleQtyMap.get(ri.variantId);

          if (!originalQty) {
            throw new BadRequestException(
              `Variant ${ri.variantId} was not in the original sale`,
            );
          }

          const alreadyReturned = returnedQtyMap.get(ri.variantId) ?? new Decimal(0);
          const returnable = originalQty.minus(alreadyReturned);

          if (qty.gt(returnable)) {
            throw new BadRequestException(
              `Return quantity ${qty} exceeds remaining returnable quantity ${returnable} for variant ${ri.variantId}`,
            );
          }
          returnedQtyMap.set(ri.variantId, alreadyReturned.plus(qty));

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
          } else if (ri.condition === 'QUARANTINE') {
            await applyStockDelta(tx as never, ri.variantId, warehouseId, {
              quarantineQty: qty.toNumber(),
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

  async findAllReturns(saleId?: string, branchId?: string, page = 1, limit = 20, actor?: UserPayload) {
    const scopedBranch = branchIdWhere(actor, branchId);
    const where = {
      ...(saleId ? { saleId } : {}),
      ...(scopedBranch.branchId ? { sale: { branchId: scopedBranch.branchId } } : {}),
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
