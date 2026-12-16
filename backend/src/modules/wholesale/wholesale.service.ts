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
import {
  CreateQuotationDto,
  UpdateQuotationDto,
  ConvertQuotationDto,
  FulfillOrderDto,
  RecordWholesalePaymentDto,
  IssueCreditNoteDto,
} from './dto/wholesale.dto';
import {
  nextRef,
  availableToSellForUpdate,
  applyStockDelta,
} from '../../common/utils/sequence.util';

@Injectable()
export class WholesaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Quotations ─────────────────────────────────────────────────────────────

  private async buildLineData(
    items: Array<{ variantId: string; quantity: string; unitPrice?: string; discountPct?: string }>,
    priceField: 'wholesalePrice' | 'retailPrice' = 'wholesalePrice',
  ) {
    const variantIds = [...new Set(items.map((i) => i.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      include: { product: { select: { name: true } } },
    });

    if (variants.length !== variantIds.length) {
      const found = new Set(variants.map((v) => v.id));
      const missing = variantIds.filter((id) => !found.has(id));
      throw new NotFoundException(`Variant(s) not found: ${missing.join(', ')}`);
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));
    let subtotal = new Decimal(0);
    let discountTotal = new Decimal(0);

    const lineData = items.map((item) => {
      const variant = variantMap.get(item.variantId)!;
      const qty = new Decimal(item.quantity);
      const unitPrice = item.unitPrice
        ? new Decimal(item.unitPrice)
        : new Decimal(String(variant[priceField]));
      const discountPct = item.discountPct ? new Decimal(item.discountPct) : new Decimal(0);
      const taxPct = new Decimal(0);

      const lineSub = qty.times(unitPrice);
      const lineDisc = lineSub.times(discountPct.div(100));
      const lineAfterDisc = lineSub.minus(lineDisc);
      const lineTax = lineAfterDisc.times(taxPct.div(100));
      const lineTotal = lineAfterDisc.plus(lineTax);

      subtotal = subtotal.plus(lineSub);
      discountTotal = discountTotal.plus(lineDisc);

      return {
        variantId: item.variantId,
        productName: variant.product.name,
        sku: variant.sku,
        quantity: qty,
        unitPrice,
        discountPct,
        taxPct,
        lineTotal,
      };
    });

    const taxTotal = new Decimal(0);
    const total = subtotal.minus(discountTotal).plus(taxTotal);
    return { lineData, subtotal, discountTotal, taxTotal, total };
  }

  async createQuotation(dto: CreateQuotationDto, actor: UserPayload) {
    // Validate customer
    const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    const { lineData, subtotal, discountTotal, taxTotal, total } =
      await this.buildLineData(dto.items);

    const quotation = await this.prisma.$transaction(async (tx) => {
      const ref = await nextRef(tx as never, 'seq_wholesale_quote', 'QUO');
      const q = await tx.quotation.create({
        data: {
          customerId: dto.customerId,
          branchId: dto.branchId,
          createdById: actor.sub,
          status: 'DRAFT',
          quotationRef: ref,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          notes: dto.notes,
          subtotal: subtotal.toFixed(4),
          discountTotal: discountTotal.toFixed(4),
          taxTotal: taxTotal.toFixed(4),
          total: total.toFixed(4),
        },
      });

      await tx.quotationItem.createMany({
        data: lineData.map((l) => ({
          quotationId: q.id,
          variantId: l.variantId,
          quantity: l.quantity.toFixed(4),
          unitPrice: l.unitPrice.toFixed(4),
          discountPct: l.discountPct.toFixed(2),
          taxPct: l.taxPct.toFixed(2),
          lineTotal: l.lineTotal.toFixed(4),
        })),
      });

      return q;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'QUOTATION_CREATED',
      entityType: 'quotation',
      entityId: quotation.id,
      afterData: { quotationRef: quotation.quotationRef, total: total.toFixed(4) },
    });

    return this.findOneQuotation(quotation.id);
  }

  async findAllQuotations(pagination: PaginationDto, customerId?: string, status?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...(customerId ? { customerId } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [total, quotations] = await this.prisma.$transaction([
      this.prisma.quotation.count({ where }),
      this.prisma.quotation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    return { data: quotations, meta: buildMeta(total, page, limit) };
  }

  async findOneQuotation(id: string) {
    const q = await this.prisma.quotation.findUnique({
      where: { id },
      include: {
        items: true,
        customer: { select: { id: true, name: true, creditLimit: true } },
        salesOrder: { select: { id: true, orderRef: true, status: true } },
      },
    });
    if (!q) throw new NotFoundException('Quotation not found');
    return q;
  }

  async sendQuotation(id: string, actor: UserPayload) {
    const q = await this.prisma.quotation.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('Quotation not found');
    if (q.status !== 'DRAFT') {
      throw new BadRequestException('Only draft quotations can be sent');
    }

    await this.prisma.quotation.update({ where: { id }, data: { status: 'SENT' } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'QUOTATION_SENT',
      entityType: 'quotation',
      entityId: id,
    });

    return { id, status: 'SENT' };
  }

  async declineQuotation(id: string, actor: UserPayload) {
    const q = await this.prisma.quotation.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('Quotation not found');
    if (!['DRAFT', 'SENT'].includes(q.status)) {
      throw new BadRequestException('Quotation cannot be declined in its current state');
    }

    await this.prisma.quotation.update({ where: { id }, data: { status: 'DECLINED' } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'QUOTATION_DECLINED',
      entityType: 'quotation',
      entityId: id,
    });

    return { id, status: 'DECLINED' };
  }

  // ── Convert quotation to sales order (reserves stock) ─────────────────────

  async convertToOrder(id: string, dto: ConvertQuotationDto, actor: UserPayload) {
    const q = await this.prisma.quotation.findUnique({
      where: { id },
      include: { items: true, customer: true, salesOrder: true },
    });

    if (!q) throw new NotFoundException('Quotation not found');
    if (!['DRAFT', 'SENT', 'ACCEPTED'].includes(q.status)) {
      throw new BadRequestException('Quotation cannot be converted in its current state');
    }
    if (q.salesOrder) {
      throw new ConflictException('Quotation has already been converted to an order');
    }

    // Check credit limit if customer has one configured
    const creditLimit = new Decimal(String(q.customer.creditLimit));
    if (creditLimit.gt(0)) {
      const outstanding = await this.getOutstandingBalance(q.customerId);
      if (outstanding.plus(new Decimal(String(q.total))).gt(creditLimit)) {
        throw new BadRequestException(
          `Credit limit exceeded. Limit: ${creditLimit.toFixed(2)}, Outstanding: ${outstanding.toFixed(2)}, Order: ${new Decimal(String(q.total)).toFixed(2)}`,
        );
      }
    }

    const salesOrder = await this.prisma.$transaction(
      async (tx) => {
        const orderRef = await nextRef(tx as never, 'seq_wholesale_order', 'ORD');

        const order = await tx.salesOrder.create({
          data: {
            customerId: q.customerId,
            branchId: q.branchId,
            quotationId: q.id,
            createdById: actor.sub,
            status: 'CONFIRMED',
            orderRef,
            paymentTermDays: dto.paymentTermDays ?? q.customer.paymentTermDays,
            notes: dto.notes,
            subtotal: q.subtotal,
            discountTotal: q.discountTotal,
            taxTotal: q.taxTotal,
            total: q.total,
          },
        });

        // Create order items and reserve stock (find default warehouse)
        const warehouse = await tx.warehouse.findFirst({
          where: { branchId: q.branchId, isDefault: true, isActive: true },
          select: { id: true },
        });

        await tx.salesOrderItem.createMany({
          data: q.items.map((qi) => ({
            orderId: order.id,
            variantId: qi.variantId,
            orderedQty: qi.quantity,
            unitPriceSnapshot: qi.unitPrice,
            discountPct: qi.discountPct,
            taxPct: qi.taxPct,
            lineTotal: qi.lineTotal,
          })),
        });

        // Reserve stock for each line item
        if (warehouse) {
          for (const qi of q.items) {
            const qty = new Decimal(String(qi.quantity));

            // Lock and check available
            const available = await availableToSellForUpdate(
              tx as never,
              qi.variantId,
              warehouse.id,
            );

            if (available.lt(qty)) {
              throw new BadRequestException(
                `Insufficient stock for variant ${qi.variantId}: available ${available.toFixed(4)}`,
              );
            }

            // Write REPAIR_RESERVATION-type movement (re-use pattern for wholesale reservation)
            await tx.stockMovement.create({
              data: {
                variantId: qi.variantId,
                warehouseId: warehouse.id,
                movementType: 'ADJUSTMENT', // represents reservation in balance delta below
                quantity: qty.negated().toFixed(4),
                fromState: 'ON_HAND',
                toState: 'RESERVED',
                sourceType: 'SALES_ORDER',
                sourceId: order.id,
                actorId: actor.sub,
                actorEmail: actor.email,
                notes: `Reserved for order ${orderRef}`,
              },
            });

            await applyStockDelta(tx as never, qi.variantId, warehouse.id, {
              onHandQty: qty.negated().toNumber(),
              reservedQty: qty.toNumber(),
            });
          }
        }

        // Mark quotation as converted
        await tx.quotation.update({ where: { id }, data: { status: 'CONVERTED' } });

        return order;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'QUOTATION_CONVERTED',
      entityType: 'salesOrder',
      entityId: salesOrder.id,
      afterData: { orderRef: salesOrder.orderRef },
    });

    return this.findOneOrder(salesOrder.id);
  }

  // ── Sales Orders ──────────────────────────────────────────────────────────

  async findAllOrders(pagination: PaginationDto, customerId?: string, status?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...(customerId ? { customerId } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [total, orders] = await this.prisma.$transaction([
      this.prisma.salesOrder.count({ where }),
      this.prisma.salesOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true } },
          _count: { select: { items: true, invoices: true } },
        },
      }),
    ]);

    return { data: orders, meta: buildMeta(total, page, limit) };
  }

  async findOneOrder(id: string) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id },
      include: {
        items: { include: { variant: { select: { sku: true, product: { select: { name: true } } } } } },
        customer: { select: { id: true, name: true } },
        invoices: { select: { id: true, invoiceNumber: true, status: true, total: true, paidAmount: true } },
        quotation: { select: { id: true, quotationRef: true } },
      },
    });
    if (!order) throw new NotFoundException('Sales order not found');
    return order;
  }

  async cancelOrder(id: string, actor: UserPayload) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Sales order not found');
    if (order.status === 'FULFILLED') {
      throw new BadRequestException('Fulfilled orders cannot be cancelled');
    }

    // Find warehouse via stock movements
    const mv = await this.prisma.stockMovement.findFirst({
      where: { sourceType: 'SALES_ORDER', sourceId: id },
      select: { warehouseId: true },
    });

    await this.prisma.$transaction(
      async (tx) => {
        await tx.salesOrder.update({ where: { id }, data: { status: 'CANCELLED' } });

        // Release reservations
        if (mv) {
          for (const item of order.items) {
            const qty = new Decimal(String(item.orderedQty)).minus(String(item.invoicedQty));
            if (qty.gt(0)) {
              await tx.stockMovement.create({
                data: {
                  variantId: item.variantId,
                  warehouseId: mv.warehouseId,
                  movementType: 'ADJUSTMENT',
                  quantity: qty.toFixed(4),
                  fromState: 'RESERVED',
                  toState: 'ON_HAND',
                  sourceType: 'ORDER_CANCEL',
                  sourceId: id,
                  actorId: actor.sub,
                  actorEmail: actor.email,
                },
              });

              await applyStockDelta(tx as never, item.variantId, mv.warehouseId, {
                onHandQty: qty.toNumber(),
                reservedQty: qty.negated().toNumber(),
              });
            }
          }
        }
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'ORDER_CANCELLED',
      entityType: 'salesOrder',
      entityId: id,
    });

    return { id, status: 'CANCELLED' };
  }

  // ── Fulfill order and create invoice ─────────────────────────────────────

  async fulfillOrder(orderId: string, dto: FulfillOrderDto, actor: UserPayload) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id: orderId },
      include: { items: true, customer: true },
    });

    if (!order) throw new NotFoundException('Sales order not found');
    if (['FULFILLED', 'CANCELLED'].includes(order.status)) {
      throw new BadRequestException(`Order cannot be fulfilled in status: ${order.status}`);
    }

    // Determine which items to fulfill
    const itemsToFulfill = dto.variantIds
      ? order.items.filter((i) => dto.variantIds!.includes(i.variantId))
      : order.items;

    if (itemsToFulfill.length === 0) {
      throw new BadRequestException('No items to fulfill');
    }

    let subtotal = new Decimal(0);
    let discountTotal = new Decimal(0);

    const invoice = await this.prisma.$transaction(
      async (tx) => {
        const invoiceNumber = await nextRef(tx as never, 'seq_wholesale_inv', 'INV');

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

        for (const item of itemsToFulfill) {
          const fulfillQty = new Decimal(String(item.orderedQty)).minus(
            String(item.invoicedQty),
          );
          if (fulfillQty.lte(0)) continue;

          const variant = await tx.productVariant.findUnique({
            where: { id: item.variantId },
            include: { product: { select: { name: true } } },
          });
          if (!variant) continue;

          const unitPrice = new Decimal(String(item.unitPriceSnapshot));
          const discountPct = new Decimal(String(item.discountPct));
          const taxPct = new Decimal(String(item.taxPct));

          const lineSub = fulfillQty.times(unitPrice);
          const lineDisc = lineSub.times(discountPct.div(100));
          const lineAfterDisc = lineSub.minus(lineDisc);
          const lineTotal = lineAfterDisc.times(new Decimal(1).plus(taxPct.div(100)));

          subtotal = subtotal.plus(lineSub);
          discountTotal = discountTotal.plus(lineDisc);

          lineData.push({
            variantId: item.variantId,
            productNameSnapshot: variant.product.name,
            skuSnapshot: variant.sku,
            quantity: fulfillQty,
            unitPriceSnapshot: unitPrice,
            discountPct,
            taxPct,
            lineTotal,
          });

          // Update invoicedQty on order item
          await tx.salesOrderItem.update({
            where: { id: item.id },
            data: {
              invoicedQty: new Decimal(String(item.invoicedQty))
                .plus(fulfillQty)
                .toFixed(4),
            },
          });

          // Write WHOLESALE_SALE movement (releases reservation → sold)
          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: dto.warehouseId,
              movementType: 'WHOLESALE_SALE',
              quantity: fulfillQty.negated().toFixed(4),
              fromState: 'RESERVED',
              toState: 'ON_HAND',
              sourceType: 'INVOICE',
              sourceId: orderId,
              actorId: actor.sub,
              actorEmail: actor.email,
            },
          });

          // Release reservation, net stock already deducted at order conversion
          await applyStockDelta(tx as never, item.variantId, dto.warehouseId, {
            reservedQty: fulfillQty.negated().toNumber(),
          });
        }

        const taxTotal = new Decimal(0);
        const invoiceTotal = subtotal.minus(discountTotal).plus(taxTotal);

        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + (order.paymentTermDays ?? 30));

        const inv = await tx.wholesaleInvoice.create({
          data: {
            orderId,
            customerId: order.customerId ?? null,
            invoiceNumber,
            status: 'ISSUED',
            dueDate,
            subtotal: subtotal.toFixed(4),
            discountTotal: discountTotal.toFixed(4),
            taxTotal: taxTotal.toFixed(4),
            total: invoiceTotal.toFixed(4),
            paidAmount: '0.0000',
          },
        });

        await tx.wholesaleInvoiceItem.createMany({
          data: lineData.map((l) => ({
            invoiceId: inv.id,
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

        // Update order status
        const allInvoiced = order.items.every((oi) => {
          const fulfilled = lineData.find((l) => l.variantId === oi.variantId);
          const prevInvoiced = new Decimal(String(oi.invoicedQty));
          const total = fulfilled ? prevInvoiced.plus(fulfilled.quantity) : prevInvoiced;
          return total.gte(new Decimal(String(oi.orderedQty)));
        });

        await tx.salesOrder.update({
          where: { id: orderId },
          data: { status: allInvoiced ? 'FULFILLED' : 'PARTIALLY_FULFILLED' },
        });

        return inv;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'WHOLESALE_INVOICE_CREATED',
      entityType: 'wholesaleInvoice',
      entityId: invoice.id,
      afterData: { invoiceNumber: invoice.invoiceNumber, total: String(invoice.total) },
    });

    return this.findOneInvoice(invoice.id);
  }

  // ── Invoices ──────────────────────────────────────────────────────────────

  async findAllInvoices(pagination: PaginationDto, customerId?: string, status?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...(customerId ? { customerId } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [total, invoices] = await this.prisma.$transaction([
      this.prisma.wholesaleInvoice.count({ where }),
      this.prisma.wholesaleInvoice.findMany({
        where,
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          order: { select: { orderRef: true, customer: { select: { name: true } } } },
        },
      }),
    ]);

    return { data: invoices, meta: buildMeta(total, page, limit) };
  }

  async findOneInvoice(id: string) {
    const inv = await this.prisma.wholesaleInvoice.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        creditNotes: { include: { items: true } },
        order: {
          select: {
            orderRef: true,
            customer: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv;
  }

  async recordPayment(invoiceId: string, dto: RecordWholesalePaymentDto, actor: UserPayload) {
    const invoice = await this.prisma.wholesaleInvoice.findUnique({
      where: { id: invoiceId },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    if (invoice.status === 'PAID') {
      throw new ConflictException('Invoice is already fully paid');
    }
    if (invoice.status === 'VOIDED') {
      throw new BadRequestException('Cannot record payment on a voided invoice');
    }

    const amount = new Decimal(dto.amount);
    const totalInvoice = new Decimal(String(invoice.total));
    const paidSoFar = new Decimal(String(invoice.paidAmount));
    const outstanding = totalInvoice.minus(paidSoFar);

    if (amount.gt(outstanding)) {
      throw new BadRequestException(
        `Payment ${amount.toFixed(4)} exceeds outstanding balance ${outstanding.toFixed(4)}`,
      );
    }

    const newPaidAmount = paidSoFar.plus(amount);
    const newStatus = newPaidAmount.gte(totalInvoice) ? 'PAID' : 'PARTIALLY_PAID';

    await this.prisma.$transaction([
      this.prisma.wholesalePayment.create({
        data: {
          invoiceId,
          method: dto.method as never,
          amount: amount.toFixed(4),
          reference: dto.reference ?? null,
          recordedById: actor.sub,
        },
      }),
      this.prisma.wholesaleInvoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: newPaidAmount.toFixed(4),
          status: newStatus,
        },
      }),
    ]);

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'WHOLESALE_PAYMENT_RECORDED',
      entityType: 'wholesaleInvoice',
      entityId: invoiceId,
      afterData: { amount: dto.amount, newStatus },
    });

    return { invoiceId, paidAmount: newPaidAmount.toFixed(4), status: newStatus };
  }

  async issueCreditNote(invoiceId: string, dto: IssueCreditNoteDto, actor: UserPayload) {
    const invoice = await this.prisma.wholesaleInvoice.findUnique({
      where: { id: invoiceId },
      include: { items: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const itemMap = new Map(invoice.items.map((i) => [i.variantId, i]));

    let creditAmount = new Decimal(0);

    const creditNote = await this.prisma.$transaction(async (tx) => {
      const ref = await nextRef(tx as never, 'seq_wholesale_inv', 'CN');

      const cnItems = dto.items.map((ci) => {
        const invoiceItem = itemMap.get(ci.variantId);
        if (!invoiceItem) {
          throw new BadRequestException(
            `Variant ${ci.variantId} was not on the original invoice`,
          );
        }

        const qty = new Decimal(ci.quantity);
        const unitPrice = ci.unitPrice
          ? new Decimal(ci.unitPrice)
          : new Decimal(String(invoiceItem.unitPriceSnapshot));
        const lineTotal = qty.times(unitPrice);
        creditAmount = creditAmount.plus(lineTotal);

        return {
          variantId: ci.variantId,
          productNameSnapshot: invoiceItem.productNameSnapshot,
          quantity: qty.toFixed(4),
          unitPriceSnapshot: unitPrice.toFixed(4),
          lineTotal: lineTotal.toFixed(4),
        };
      });

      const cn = await tx.creditNote.create({
        data: {
          invoiceId,
          creditNoteRef: ref,
          reason: dto.reason,
          amount: creditAmount.toFixed(4),
          issuedById: actor.sub,
        },
      });

      await tx.creditNoteItem.createMany({
        data: cnItems.map((ci) => ({ creditNoteId: cn.id, ...ci })),
      });

      return cn;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CREDIT_NOTE_ISSUED',
      entityType: 'creditNote',
      entityId: creditNote.id,
      afterData: { creditNoteRef: creditNote.creditNoteRef, amount: creditAmount.toFixed(4) },
    });

    return creditNote;
  }

  // ── Receivables helper ────────────────────────────────────────────────────

  private async getOutstandingBalance(customerId: string): Promise<Decimal> {
    const invoices = await this.prisma.wholesaleInvoice.findMany({
      where: {
        customerId,
        status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
      },
      select: { total: true, paidAmount: true },
    });

    return invoices.reduce((sum, inv) => {
      return sum.plus(new Decimal(String(inv.total)).minus(String(inv.paidAmount)));
    }, new Decimal(0));
  }

  async getReceivables(pagination: PaginationDto, customerId?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] as never[] },
      ...(customerId ? { customerId } : {}),
    };

    const [total, invoices] = await this.prisma.$transaction([
      this.prisma.wholesaleInvoice.count({ where }),
      this.prisma.wholesaleInvoice.findMany({
        where,
        orderBy: { dueDate: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          total: true,
          paidAmount: true,
          dueDate: true,
          issuedAt: true,
          order: { select: { orderRef: true, customer: { select: { id: true, name: true } } } },
        },
      }),
    ]);

    const data = invoices.map((inv) => ({
      ...inv,
      outstanding: new Decimal(String(inv.total))
        .minus(String(inv.paidAmount))
        .toFixed(4),
      isOverdue: inv.dueDate ? inv.dueDate < new Date() : false,
    }));

    return { data, meta: buildMeta(total, page, limit) };
  }
}
