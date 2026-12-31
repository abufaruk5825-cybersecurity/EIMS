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
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import { nextRef, applyStockDelta, availableToSellForUpdate } from '../../common/utils/sequence.util';
import { assertSameCurrency } from '../../common/utils/currency.util';
import {
  assertBranchAccess,
  branchIdWhere,
  getAuthorizedBranchIds,
} from '../../common/utils/branch-scope.util';
import {
  CreatePurchaseOrderDto,
  CreateSupplierInvoiceDto,
  CreateSupplierReturnDto,
  ReceivePurchaseOrderDto,
  RecordSupplierPaymentDto,
} from './dto/purchasing.dto';

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(
    pagination: PaginationDto,
    supplierId?: string,
    branchId?: string,
    status?: string,
    actor?: UserPayload,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...branchIdWhere(actor, branchId),
      ...(supplierId ? { supplierId } : {}),
      ...(status ? { status: status as never } : {}),
    };

    const [total, orders] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.count({ where }),
      this.prisma.purchaseOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          items: {
            select: {
              orderedQty: true,
              receivedQty: true,
              agreedCost: true,
            },
          },
          _count: { select: { items: true, receipts: true } },
        },
      }),
    ]);

    const data = orders.map((po) => {
      const totalAmount = po.items.reduce(
        (sum, i) =>
          sum.plus(new Decimal(String(i.agreedCost)).times(String(i.orderedQty))),
        new Decimal(0),
      );
      return {
        id: po.id,
        poNumber: po.poNumber,
        currency: (po as { currency?: string | null }).currency ?? null,
        status: po.status,
        expectedDate: po.expectedDate,
        notes: po.notes,
        createdAt: po.createdAt,
        updatedAt: po.updatedAt,
        supplier: po.supplier,
        branch: po.branch,
        totalAmount: totalAmount.toFixed(4),
        _count: po._count,
      };
    });

    return { data, meta: buildMeta(total, page, limit) };
  }

  async findOne(id: string, actor?: UserPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, phone: true, email: true } },
        branch: { select: { id: true, name: true } },
        items: {
          include: {
            variant: {
              select: {
                id: true,
                sku: true,
                costPrice: true,
                costCurrency: true,
                priceCurrency: true,
                product: { select: { id: true, name: true } },
              },
            },
          },
        },
        receipts: {
          orderBy: { receiptDate: 'desc' },
          include: {
            warehouse: { select: { id: true, name: true } },
            items: true,
          },
        },
      },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    assertBranchAccess(actor, po.branchId, 'purchase order');
    return po;
  }

  async create(dto: CreatePurchaseOrderDto, actor: UserPayload) {
    assertBranchAccess(actor, dto.branchId, 'branch');
    const [supplier, branch] = await Promise.all([
      this.prisma.supplier.findUnique({ where: { id: dto.supplierId } }),
      this.prisma.branch.findUnique({ where: { id: dto.branchId } }),
    ]);
    if (!supplier) throw new NotFoundException('Supplier not found');
    if (!branch) throw new NotFoundException('Branch not found');

    const variantIds = [...new Set(dto.items.map((i) => i.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      select: { id: true },
    });
    if (variants.length !== variantIds.length) {
      const found = new Set(variants.map((v) => v.id));
      const missing = variantIds.filter((vid) => !found.has(vid));
      throw new NotFoundException(`Variant(s) not found: ${missing.join(', ')}`);
    }

    for (const item of dto.items) {
      if (new Decimal(item.orderedQty).lte(0)) {
        throw new BadRequestException('Ordered quantity must be positive');
      }
    }

    const po = await this.prisma.$transaction(async (tx) => {
      const poNumber = await nextRef(tx as never, 'seq_purchase_order', 'PO');
      const created = await tx.purchaseOrder.create({
        data: {
          supplierId: dto.supplierId,
          branchId: dto.branchId,
          poNumber,
          ...(dto.currency ? { currency: dto.currency } : {}),
          status: 'DRAFT',
          expectedDate: dto.expectedDate ? new Date(dto.expectedDate) : null,
          notes: dto.notes ?? null,
          createdById: actor.sub,
        },
      });

      await tx.purchaseOrderItem.createMany({
        data: dto.items.map((i) => ({
          poId: created.id,
          variantId: i.variantId,
          orderedQty: new Decimal(i.orderedQty).toFixed(4),
          agreedCost: new Decimal(i.agreedCost).toFixed(4),
        })),
      });

      return created;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PO_CREATED',
      entityType: 'purchaseOrder',
      entityId: po.id,
      afterData: { poNumber: po.poNumber, supplierId: dto.supplierId },
    });

    return this.findOne(po.id);
  }

  async submit(id: string, actor: UserPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException('Purchase order not found');
    assertBranchAccess(actor, po.branchId, 'purchase order');
    if (po.status !== 'DRAFT') {
      throw new BadRequestException('Only draft purchase orders can be submitted');
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'SUBMITTED' },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PO_SUBMITTED',
      entityType: 'purchaseOrder',
      entityId: id,
    });

    return { id, status: 'SUBMITTED' };
  }

  async approve(id: string, actor: UserPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException('Purchase order not found');
    assertBranchAccess(actor, po.branchId, 'purchase order');
    if (!['DRAFT', 'SUBMITTED'].includes(po.status)) {
      throw new BadRequestException(
        `Purchase order cannot be approved in status: ${po.status}`,
      );
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'APPROVED', approvedById: actor.sub },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PO_APPROVED',
      entityType: 'purchaseOrder',
      entityId: id,
    });

    return { id, status: 'APPROVED' };
  }

  async receive(id: string, dto: ReceivePurchaseOrderDto, actor: UserPayload) {
    const [po, warehouse] = await Promise.all([
      this.prisma.purchaseOrder.findUnique({
        where: { id },
        include: { items: true },
      }),
      this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId } }),
    ]);

    if (!po) throw new NotFoundException('Purchase order not found');
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    assertBranchAccess(actor, po.branchId, 'purchase order');
    assertBranchAccess(actor, warehouse.branchId, 'warehouse');
    if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(po.status)) {
      throw new BadRequestException(
        `Only approved or partially received orders can receive goods. Current: ${po.status}`,
      );
    }

    const poItemMap = new Map(po.items.map((item) => [item.variantId, item]));
    const updatedReceivedMap = new Map(
      po.items.map((item) => [item.variantId, new Decimal(String(item.receivedQty))]),
    );

    const receipt = await this.prisma.$transaction(
      async (tx) => {
        const createdReceipt = await tx.purchaseReceipt.create({
          data: {
            poId: id,
            warehouseId: dto.warehouseId,
            receivedById: actor.sub,
            notes: dto.notes ?? null,
          },
        });

        for (const ri of dto.items) {
          const poItem = poItemMap.get(ri.variantId);
          if (!poItem) {
            throw new BadRequestException(
              `Variant ${ri.variantId} is not part of this purchase order`,
            );
          }

          const accepted = new Decimal(ri.acceptedQty);
          const damaged = new Decimal(ri.damagedQty ?? '0');
          if (accepted.isNegative() || damaged.isNegative()) {
            throw new BadRequestException('Received quantities cannot be negative');
          }
          if (accepted.isZero() && damaged.isZero()) {
            throw new BadRequestException(
              `At least one of acceptedQty or damagedQty must be positive for variant ${ri.variantId}`,
            );
          }

          const unitCost = ri.unitCost
            ? new Decimal(ri.unitCost)
            : new Decimal(String(poItem.agreedCost));

          let movementId: string | null = null;

          if (accepted.gt(0)) {
            const mv = await tx.stockMovement.create({
              data: {
                variantId: ri.variantId,
                warehouseId: dto.warehouseId,
                movementType: 'PURCHASE_RECEIPT',
                quantity: accepted.toFixed(4),
                fromState: null,
                toState: 'ON_HAND',
                sourceType: 'PO',
                sourceId: id,
                actorId: actor.sub,
                actorEmail: actor.email,
                notes: `Received against ${po.poNumber}`,
              },
            });
            movementId = mv.id;

            await applyStockDelta(tx as never, ri.variantId, dto.warehouseId, {
              onHandQty: accepted.toNumber(),
            });
          }

          if (damaged.gt(0)) {
            await tx.stockMovement.create({
              data: {
                variantId: ri.variantId,
                warehouseId: dto.warehouseId,
                movementType: 'PURCHASE_RECEIPT',
                quantity: damaged.toFixed(4),
                fromState: null,
                toState: 'DAMAGED',
                sourceType: 'PO',
                sourceId: id,
                actorId: actor.sub,
                actorEmail: actor.email,
                reasonCode: 'DAMAGED_ON_RECEIPT',
                notes: `Damaged on receipt for ${po.poNumber}`,
              },
            });

            await applyStockDelta(tx as never, ri.variantId, dto.warehouseId, {
              damagedQty: damaged.toNumber(),
            });
          }

          const poCurrency = (po as { currency?: string | null }).currency ?? null;
          if (poCurrency && ri.costCurrency) {
            assertSameCurrency(poCurrency, ri.costCurrency, `receipt item ${ri.variantId}`);
          }
          const effectiveCostCurrency = ri.costCurrency ?? poCurrency;

          await tx.purchaseReceiptItem.create({
            data: {
              receiptId: createdReceipt.id,
              variantId: ri.variantId,
              acceptedQty: accepted.toFixed(4),
              damagedQty: damaged.toFixed(4),
              unitCost: unitCost.toFixed(4),
              ...(effectiveCostCurrency ? { costCurrency: effectiveCostCurrency as never } : {}),
              movementId,
            },
          });

          const nextReceived = (updatedReceivedMap.get(ri.variantId) ?? new Decimal(0))
            .plus(accepted)
            .plus(damaged);
          updatedReceivedMap.set(ri.variantId, nextReceived);

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: { receivedQty: nextReceived.toFixed(4) },
          });
        }

        const allReceived = po.items.every((pi) =>
          (updatedReceivedMap.get(pi.variantId) ?? new Decimal(0)).gte(
            new Decimal(String(pi.orderedQty)),
          ),
        );

        await tx.purchaseOrder.update({
          where: { id },
          data: { status: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
        });

        return {
          ...createdReceipt,
          poStatus: allReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
        };
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PO_RECEIVED',
      entityType: 'purchaseOrder',
      entityId: id,
      afterData: {
        receiptId: receipt.id,
        warehouseId: dto.warehouseId,
        poStatus: receipt.poStatus,
      },
    });

    return receipt;
  }

  async cancel(id: string, actor: UserPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException('Purchase order not found');
    assertBranchAccess(actor, po.branchId, 'purchase order');
    if (po.status === 'CANCELLED') {
      throw new ConflictException('Purchase order is already cancelled');
    }
    if (['PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED'].includes(po.status)) {
      throw new BadRequestException(
        `Cannot cancel a purchase order in status: ${po.status}`,
      );
    }

    await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PO_CANCELLED',
      entityType: 'purchaseOrder',
      entityId: id,
    });

    return { id, status: 'CANCELLED' };
  }

  // ── Supplier Invoices & Payments ──────────────────────────────────────────

  async listInvoices(
    pagination: PaginationDto,
    supplierId?: string,
    status?: string,
    actor?: UserPayload,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;
    const scopedBranch = branchIdWhere(actor);
    const where = {
      ...(scopedBranch.branchId ? { po: { branchId: scopedBranch.branchId } } : {}),
      ...(supplierId ? { supplierId } : {}),
      ...(status ? { status: status as never } : {}),
    };
    const [total, invoices] = await this.prisma.$transaction([
      this.prisma.supplierInvoice.count({ where }),
      this.prisma.supplierInvoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true } },
          po: { select: { id: true, poNumber: true, currency: true } },
          payments: { orderBy: { paidAt: 'desc' } },
        },
      }),
    ]);
    return {
      data: invoices.map((inv) => ({
        ...inv,
        outstanding: new Decimal(String(inv.amount)).minus(String(inv.paidAmount)).toFixed(4),
      })),
      meta: buildMeta(total, page, limit),
    };
  }

  async getInvoice(id: string, actor?: UserPayload) {
    const inv = await this.prisma.supplierInvoice.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, phone: true, email: true } },
        po: { select: { id: true, poNumber: true, currency: true, branchId: true } },
        payments: { orderBy: { paidAt: 'desc' } },
      },
    });
    if (!inv) throw new NotFoundException('Supplier invoice not found');
    assertBranchAccess(actor, inv.po?.branchId, 'supplier invoice');
    return {
      ...inv,
      outstanding: new Decimal(String(inv.amount)).minus(String(inv.paidAmount)).toFixed(4),
    };
  }

  async createInvoice(dto: CreateSupplierInvoiceDto, actor: UserPayload) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    let poCurrency: string | null = null;
    if (dto.poId) {
      const po = await this.prisma.purchaseOrder.findUnique({ where: { id: dto.poId } });
      if (!po) throw new NotFoundException('Purchase order not found');
      assertBranchAccess(actor, po.branchId, 'purchase order');
      if (po.supplierId !== dto.supplierId) {
        throw new BadRequestException('Purchase order does not belong to the selected supplier');
      }
      poCurrency = (po as { currency?: string | null }).currency ?? null;
      if (poCurrency && dto.currency) {
        assertSameCurrency(poCurrency, dto.currency, 'supplier invoice');
      }
    } else if (actor && !actor.isGlobalScope) {
      assertBranchAccess(actor, null, 'unlinked supplier invoice');
    }

    const amount = new Decimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Invoice amount must be greater than zero');
    }

    const effectiveCurrency = dto.currency ?? poCurrency;
    const invoice = await this.prisma.supplierInvoice.create({
      data: {
        supplierId: dto.supplierId,
        poId: dto.poId ?? null,
        invoiceRef: dto.invoiceRef.trim(),
        amount: amount.toFixed(4),
        ...(effectiveCurrency ? { currency: effectiveCurrency as never } : {}),
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        paidAmount: '0.0000',
        status: 'UNPAID',
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_INVOICE_CREATED',
      entityType: 'supplierInvoice',
      entityId: invoice.id,
      afterData: { invoiceRef: invoice.invoiceRef, amount: amount.toFixed(4), currency: effectiveCurrency },
    });

    return this.getInvoice(invoice.id);
  }

  async recordInvoicePayment(
    invoiceId: string,
    dto: RecordSupplierPaymentDto,
    actor: UserPayload,
  ) {
    const amount = new Decimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.supplierInvoice.findUnique({
        where: { id: invoiceId },
        include: { po: { select: { branchId: true } } },
      });
      if (!inv) throw new NotFoundException('Supplier invoice not found');
      assertBranchAccess(actor, inv.po?.branchId, 'supplier invoice');
      if (inv.status === 'PAID') {
        throw new ConflictException('Supplier invoice is already fully paid');
      }

      const invCurrency = (inv as { currency?: string | null }).currency ?? null;
      if (invCurrency && dto.currency) {
        assertSameCurrency(invCurrency, dto.currency, 'supplier payment');
      }

      const invTotal = new Decimal(String(inv.amount));
      const paidSoFar = new Decimal(String(inv.paidAmount));
      const outstanding = invTotal.minus(paidSoFar);
      if (amount.gt(outstanding)) {
        throw new BadRequestException(
          `Payment ${amount.toFixed(4)} exceeds outstanding balance ${outstanding.toFixed(4)}`,
        );
      }

      const newPaid = paidSoFar.plus(amount);
      const nextStatus = newPaid.gte(invTotal) ? 'PAID' : 'PARTIAL';

      // Optimistic concurrency guard: only update if paidAmount hasn't changed concurrently
      const locked = await tx.supplierInvoice.updateMany({
        where: { id: invoiceId, paidAmount: inv.paidAmount },
        data: { paidAmount: newPaid.toFixed(4), status: nextStatus },
      });
      if (locked.count === 0) {
        throw new ConflictException('Supplier invoice balance changed concurrently; retry payment');
      }

      await tx.supplierPayment.create({
        data: {
          invoiceId,
          amount: amount.toFixed(4),
          ...(invCurrency ? { currency: invCurrency as never } : {}),
          method: dto.method,
          reference: dto.reference?.trim() || null,
          recordedById: actor.sub,
        },
      });

      return { id: invoiceId, paidAmount: newPaid.toFixed(4), status: nextStatus, currency: invCurrency };
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_PAYMENT_RECORDED',
      entityType: 'supplierInvoice',
      entityId: invoiceId,
      afterData: { amount: amount.toFixed(4), status: updated.status, currency: updated.currency },
    });

    return updated;
  }

  // ── Supplier Returns (PENDING -> APPROVED | CANCELLED) ────────────────────

  async listReturns(pagination: PaginationDto, supplierId?: string, status?: string, actor?: UserPayload) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;
    const where = {
      ...(supplierId ? { supplierId } : {}),
      ...(status ? { status } : {}),
    };
    if (actor && !actor.isGlobalScope) {
      const allowed = getAuthorizedBranchIds(actor);
      const warehouses = await this.prisma.warehouse.findMany({
        where: { branchId: { in: allowed } },
        select: { id: true },
      });
      const whIds = warehouses.map((w) => w.id);
      Object.assign(where, { warehouseId: { in: whIds } });
    }
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.supplierReturn.count({ where }),
      this.prisma.supplierReturn.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true } },
          items: true,
        },
      }),
    ]);
    return { data: rows, meta: buildMeta(total, page, limit) };
  }

  async getReturn(id: string, actor?: UserPayload) {
    const sr = await this.prisma.supplierReturn.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true } },
        items: true,
      },
    });
    if (!sr) throw new NotFoundException('Supplier return not found');
    if (actor && !actor.isGlobalScope) {
      if (!sr.warehouseId) {
        assertBranchAccess(actor, null, 'supplier return');
      }
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: sr.warehouseId! },
        select: { branchId: true },
      });
      assertBranchAccess(actor, wh?.branchId, 'supplier return');
    }
    return sr;
  }

  async createReturn(dto: CreateSupplierReturnDto, actor: UserPayload) {
    const [supplier, warehouse] = await Promise.all([
      this.prisma.supplier.findUnique({ where: { id: dto.supplierId } }),
      this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId } }),
    ]);
    if (!supplier) throw new NotFoundException('Supplier not found');
    if (!warehouse || !warehouse.isActive) throw new NotFoundException('Warehouse not found or inactive');
    assertBranchAccess(actor, warehouse.branchId, 'warehouse');

    let poCurrency: string | null = null;
    if (dto.poId) {
      const po = await this.prisma.purchaseOrder.findUnique({ where: { id: dto.poId } });
      if (!po) throw new NotFoundException('Purchase order not found');
      assertBranchAccess(actor, po.branchId, 'purchase order');
      if (po.supplierId !== dto.supplierId) {
        throw new BadRequestException('Purchase order does not belong to the selected supplier');
      }
      poCurrency = (po as { currency?: string | null }).currency ?? null;
      if (poCurrency && dto.currency) {
        assertSameCurrency(poCurrency, dto.currency, 'supplier return');
      }
    }

    const variantIds = [...new Set(dto.items.map((i) => i.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      select: { id: true },
    });
    if (variants.length !== variantIds.length) {
      throw new NotFoundException('One or more variants were not found or are inactive');
    }

    let totalAmount = new Decimal(0);
    for (const item of dto.items) {
      const qty = new Decimal(item.quantity);
      const cost = new Decimal(item.unitCost);
      if (qty.lte(0)) throw new BadRequestException('Return quantity must be greater than zero');
      if (cost.lt(0)) throw new BadRequestException('Unit cost cannot be negative');
      totalAmount = totalAmount.plus(qty.times(cost));
    }

    const effectiveCurrency = dto.currency ?? poCurrency;
    const created = await this.prisma.$transaction(async (tx) => {
      const sr = await tx.supplierReturn.create({
        data: {
          supplierId: dto.supplierId,
          poId: dto.poId ?? null,
          warehouseId: dto.warehouseId,
          ...(effectiveCurrency ? { currency: effectiveCurrency as never } : {}),
          totalAmount: totalAmount.toFixed(4),
          status: 'PENDING',
          reason: dto.reason.trim(),
          createdById: actor.sub,
        },
      });
      await tx.supplierReturnItem.createMany({
        data: dto.items.map((i) => ({
          returnId: sr.id,
          variantId: i.variantId,
          quantity: new Decimal(i.quantity).toFixed(4),
          unitCostSnapshot: new Decimal(i.unitCost).toFixed(4),
          ...(effectiveCurrency ? { costCurrency: effectiveCurrency as never } : {}),
          fromState: i.fromState ?? 'ON_HAND',
        })),
      });
      return sr;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_RETURN_CREATED',
      entityType: 'supplierReturn',
      entityId: created.id,
      afterData: { supplierId: dto.supplierId, totalAmount: totalAmount.toFixed(4), currency: effectiveCurrency },
    });

    return this.getReturn(created.id);
  }

  async approveReturn(id: string, actor: UserPayload) {
    const sr = await this.prisma.supplierReturn.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!sr) throw new NotFoundException('Supplier return not found');
    if (sr.status !== 'PENDING') {
      throw new BadRequestException(`Only pending supplier returns can be approved. Current: ${sr.status}`);
    }
    if (!sr.warehouseId) {
      throw new BadRequestException('Supplier return is missing a source warehouse');
    }
    const warehouseId = sr.warehouseId;
    if (actor && !actor.isGlobalScope) {
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: warehouseId },
        select: { branchId: true },
      });
      assertBranchAccess(actor, wh?.branchId, 'supplier return');
    }

    await this.prisma.$transaction(
      async (tx) => {
        const transitioned = await tx.supplierReturn.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'APPROVED', approvedById: actor.sub, approvedAt: new Date() },
        });
        if (transitioned.count === 0) {
          throw new ConflictException('Supplier return was already approved or cancelled');
        }

        for (const item of sr.items) {
          const qty = new Decimal(String(item.quantity));
          const isDamaged = item.fromState === 'DAMAGED';

          if (isDamaged) {
            const bal = await tx.stockBalance.findUnique({
              where: { variantId_warehouseId: { variantId: item.variantId, warehouseId } },
            });
            const damagedAvail = new Decimal(String(bal?.damagedQty ?? '0'));
            if (damagedAvail.lt(qty)) {
              throw new BadRequestException(
                `Insufficient damaged stock for variant ${item.variantId}: available ${damagedAvail.toFixed(4)}, requested ${qty.toFixed(4)}`,
              );
            }
          } else {
            const available = await availableToSellForUpdate(tx as never, item.variantId, warehouseId);
            if (available.lt(qty)) {
              throw new BadRequestException(
                `Insufficient stock for variant ${item.variantId}: available ${available.toFixed(4)}, requested ${qty.toFixed(4)}`,
              );
            }
          }

          const mv = await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId,
              movementType: 'SUPPLIER_RETURN',
              quantity: qty.negated().toFixed(4),
              fromState: isDamaged ? 'DAMAGED' : 'ON_HAND',
              toState: isDamaged ? 'DAMAGED' : 'ON_HAND',
              sourceType: 'SUPPLIER_RETURN',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
              reasonCode: 'SUPPLIER_RETURN',
              notes: sr.reason,
            },
          });

          await applyStockDelta(
            tx as never,
            item.variantId,
            warehouseId,
            isDamaged ? { damagedQty: qty.negated().toNumber() } : { onHandQty: qty.negated().toNumber() },
          );

          await tx.supplierReturnItem.update({
            where: { id: item.id },
            data: { movementId: mv.id },
          });
        }
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_RETURN_APPROVED',
      entityType: 'supplierReturn',
      entityId: id,
    });

    return this.getReturn(id);
  }

  async cancelReturn(id: string, actor: UserPayload) {
    if (actor && !actor.isGlobalScope) {
      const existing = await this.prisma.supplierReturn.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Supplier return not found');
      if (!existing.warehouseId) {
        assertBranchAccess(actor, null, 'supplier return');
      }
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: existing.warehouseId! },
        select: { branchId: true },
      });
      assertBranchAccess(actor, wh?.branchId, 'supplier return');
    }
    const res = await this.prisma.supplierReturn.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (res.count === 0) {
      const existing = await this.prisma.supplierReturn.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Supplier return not found');
      throw new BadRequestException(`Cannot cancel supplier return in status: ${existing.status}`);
    }
    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_RETURN_CANCELLED',
      entityType: 'supplierReturn',
      entityId: id,
    });
    return { id, status: 'CANCELLED' };
  }
}
