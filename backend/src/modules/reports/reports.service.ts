/**
 * EIMS Reports Service
 *
 * All reports read from real database rows — no hardcoded figures.
 * Each method documents its formula and filter behaviour inline.
 *
 * COSTING NOTE: New sales and wholesale invoices store immutable
 * unitCostSnapshot + costCurrency at transaction time. Legacy rows without
 * snapshots fall back to variant.costPrice (retail) or are excluded (wholesale).
 * Labelled "estimate" in all responses until OD-005 costing method is confirmed.
 */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { buildMeta } from '../../common/dto/pagination.dto';
import { UserPayload } from '../../common/types/user-payload.type';
import {
  assertBranchAccess,
  branchIdWhere,
  resolveScopedBranchIds,
} from '../../common/utils/branch-scope.util';
import { sumByCurrency } from '../../common/utils/currency.util';
import {
  SalesReportFilterDto,
  WholesaleReportFilterDto,
  RepairReportFilterDto,
  PurchaseReportFilterDto,
  InventoryReportFilterDto,
  StockMovementReportFilterDto,
  CustomerReportFilterDto,
  SupplierReportFilterDto,
  AuditReportFilterDto,
} from './dto/report-filters.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  // ─────────────────────────────────────────────────────────────────────────
  // Helper: build date range filter
  // ─────────────────────────────────────────────────────────────────────────

  private dateRange(from?: string, to?: string) {
    if (!from && !to) return undefined;
    const toDate = to
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to)
      : undefined;
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };
  }

  private async resolveWarehouseScope(
    actor: UserPayload | undefined,
    warehouseId?: string,
  ): Promise<{ warehouseId?: string; warehouse?: { branchId: string | { in: string[] } } }> {
    const scopedBranchIds = resolveScopedBranchIds(actor);
    if (warehouseId) {
      if (scopedBranchIds) {
        const wh = await this.prisma.warehouse.findUnique({
          where: { id: warehouseId },
          select: { branchId: true },
        });
        if (!wh) throw new NotFoundException('Warehouse not found');
        assertBranchAccess(actor, wh.branchId, 'warehouse');
      }
      return { warehouseId };
    }
    if (!scopedBranchIds) return {};
    return {
      warehouse: {
        branchId: scopedBranchIds.length === 1 ? scopedBranchIds[0] : { in: scopedBranchIds },
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 1. RETAIL SALES REPORT
  //    Formula: revenue = SUM(sale_items.lineTotal) for COMPLETED sales
  //    Filters: branchId, cashierId, categoryId, customerId, date range
  // ─────────────────────────────────────────────────────────────────────────

  async salesReport(filter: SalesReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor, filter.branchId);

    const where = {
      status: 'COMPLETED' as const,
      ...bWhere,
      ...(filter.cashierId ? { cashierId: filter.cashierId } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.categoryId
        ? { items: { some: { variant: { product: { categoryId: filter.categoryId } } } } }
        : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { completedAt: this.dateRange(filter.from, filter.to) }
        : {}),
    };

    const [total, sales] = await this.prisma.$transaction([
      this.prisma.sale.count({ where }),
      this.prisma.sale.findMany({
        where,
        orderBy: { completedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: {
            include: {
              variant: {
                select: {
                  costPrice: true,
                  costCurrency: true,
                  product: { select: { name: true, categoryId: true } },
                },
              },
            },
          },
          payments: { select: { method: true, amount: true } },
          customer: { select: { id: true, name: true } },
          cashier: { select: { firstName: true, lastName: true } },
          branch: { select: { name: true } },
        },
      }),
    ]);

    // Filter by category after fetch (Prisma can't do nested OR on category easily here)
    const filtered = filter.categoryId
      ? sales.filter((s) =>
          s.items.some(
            (i) => i.variant.product.categoryId === filter.categoryId,
          ),
        )
      : sales;

    // Per-sale enrichment: add grossMarginEstimate per line
    const enriched = filtered.map((s) => {
      const saleCurrency = (s as { currency?: string | null }).currency ?? null;
      let revenueTotal = new Decimal(0);
      let costTotal = new Decimal(0);
      let hasCostMismatch = false;
      let usedLegacyCostProxy = false;

      const enrichedItems = s.items.map((item) => {
        const lineRevenue = new Decimal(String(item.lineTotal));
        const itemSnapCost = (item as { unitCostSnapshot?: unknown }).unitCostSnapshot;
        const itemSnapCur = (item as { costCurrency?: string | null }).costCurrency ?? null;
        const variantCostCur = (item.variant as { costCurrency?: string | null }).costCurrency ?? null;
        const unitCost =
          itemSnapCost !== undefined && itemSnapCost !== null
            ? new Decimal(String(itemSnapCost))
            : new Decimal(String(item.variant.costPrice));
        const costCurrency = itemSnapCost !== undefined && itemSnapCost !== null ? itemSnapCur : variantCostCur;
        if (itemSnapCost === undefined || itemSnapCost === null) usedLegacyCostProxy = true;
        const lineCost = unitCost.times(String(item.quantity));
        const costMatchesSale = !saleCurrency || !costCurrency || saleCurrency === costCurrency;
        revenueTotal = revenueTotal.plus(lineRevenue);
        if (costMatchesSale) {
          costTotal = costTotal.plus(lineCost);
        } else {
          hasCostMismatch = true;
        }
        return {
          ...item,
          costCurrency,
          costSource: itemSnapCost !== undefined && itemSnapCost !== null ? 'HISTORICAL_SNAPSHOT' : 'CURRENT_COST_PROXY',
          grossMarginEstimate: costMatchesSale ? lineRevenue.minus(lineCost).toFixed(4) : null,
        };
      });

      return {
        id: s.id,
        receiptNumber: s.receiptNumber,
        currency: saleCurrency,
        completedAt: s.completedAt,
        branch: s.branch,
        cashier: s.cashier,
        customer: s.customer,
        subtotal: String(s.subtotal),
        discountTotal: String(s.discountTotal),
        total: String(s.total),
        payments: s.payments,
        items: enrichedItems,
        grossMarginEstimate: hasCostMismatch ? null : revenueTotal.minus(costTotal).toFixed(4),
        grossMarginNote: hasCostMismatch
          ? 'Gross margin omitted: cost currency does not match sale currency'
          : usedLegacyCostProxy
            ? 'Estimate uses current costPrice for legacy lines without a historical unitCostSnapshot'
            : 'Calculated from immutable historical unitCostSnapshot',
      };
    });

    // Aggregate summary (strict per-currency breakdown; legacy scalars nulled when mixed)
    const revenueByCurrency = sumByCurrency(enriched, (r) => r.currency, (r) => r.total);
    const discountByCurrency = sumByCurrency(enriched, (r) => r.currency, (r) => r.discountTotal);
    const mixedCurrencies = Object.keys(revenueByCurrency).length > 1;
    const summary = {
      saleCount: enriched.length,
      mixedCurrencies,
      totalRevenue: mixedCurrencies
        ? null
        : enriched.reduce((s, r) => s.plus(r.total), new Decimal(0)).toFixed(4),
      totalDiscount: mixedCurrencies
        ? null
        : enriched.reduce((s, r) => s.plus(r.discountTotal), new Decimal(0)).toFixed(4),
      grossMarginEstimate: mixedCurrencies
        ? null
        : enriched
            .reduce((s, r) => (r.grossMarginEstimate !== null ? s.plus(r.grossMarginEstimate) : s), new Decimal(0))
            .toFixed(4),
      revenueByCurrency,
      discountByCurrency,
    };

    return {
      summary,
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        revenue: 'SUM(sale_items.lineTotal) for COMPLETED sales',
        grossMargin: 'revenue − SUM(costPrice × quantity) [ESTIMATE — costing method pending]',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 2. WHOLESALE SALES REPORT
  //    Formula: revenue = SUM(wholesale_invoice_items.lineTotal) for non-VOIDED invoices
  //    Filters: branchId, customerId, status, date range
  // ─────────────────────────────────────────────────────────────────────────

  async wholesaleReport(filter: WholesaleReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor, filter.branchId);

    const where = {
      status: { not: 'VOIDED' as const },
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { issuedAt: this.dateRange(filter.from, filter.to) }
        : {}),
      ...(bWhere.branchId ? { order: { branchId: bWhere.branchId } } : {}),
    };

    const [total, invoices] = await this.prisma.$transaction([
      this.prisma.wholesaleInvoice.count({ where }),
      this.prisma.wholesaleInvoice.findMany({
        where,
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: true,
          payments: { select: { method: true, amount: true, currency: true, paidAt: true } },
          creditNotes: { select: { id: true, creditNoteRef: true, amount: true, currency: true, issuedAt: true } },
          order: {
            select: {
              orderRef: true,
              currency: true,
              customer: { select: { id: true, name: true } },
              branch: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const getInvCur = (i: (typeof invoices)[number]) =>
      i.currency ?? i.order?.currency ?? null;

    const invoicedByCurrency = sumByCurrency(invoices, getInvCur, (i) => i.total);
    const paidByCurrency = sumByCurrency(invoices, getInvCur, (i) => i.paidAmount);
    const outstandingByCurrency = sumByCurrency(
      invoices,
      getInvCur,
      (i) => new Decimal(String(i.total)).minus(String(i.paidAmount)),
    );

    const allCreditNotes = invoices.flatMap((i) =>
      ((i as { creditNotes?: Array<{ amount: unknown; currency?: string | null }> }).creditNotes ?? []).map((cn) => ({
        amount: cn.amount,
        currency: cn.currency ?? getInvCur(i),
      })),
    );
    const creditNotesByCurrency = sumByCurrency(allCreditNotes, (cn) => cn.currency, (cn) => cn.amount);
    const distinctCurrencies = new Set([
      ...Object.keys(invoicedByCurrency),
      ...Object.keys(paidByCurrency),
      ...Object.keys(creditNotesByCurrency),
    ]);
    const mixedCurrencies = distinctCurrencies.size > 1;

    const summary = {
      invoiceCount: invoices.length,
      creditNoteCount: allCreditNotes.length,
      mixedCurrencies,
      invoicedByCurrency,
      paidByCurrency,
      outstandingByCurrency,
      creditNotesByCurrency,
      // Combined scalar totals are nulled whenever multiple currencies are present
      totalInvoiced: mixedCurrencies
        ? null
        : invoices
            .reduce((s, i) => s.plus(String(i.total)), new Decimal(0))
            .toFixed(4),
      totalPaid: mixedCurrencies
        ? null
        : invoices
            .reduce((s, i) => s.plus(String(i.paidAmount)), new Decimal(0))
            .toFixed(4),
      totalOutstanding: mixedCurrencies
        ? null
        : invoices
            .reduce(
              (s, i) =>
                s.plus(new Decimal(String(i.total)).minus(String(i.paidAmount))),
              new Decimal(0),
            )
            .toFixed(4),
      totalCreditNotes: mixedCurrencies
        ? null
        : allCreditNotes
            .reduce((s, cn) => s.plus(String(cn.amount)), new Decimal(0))
            .toFixed(4),
    };

    return {
      summary,
      data: invoices,
      meta: buildMeta(total, page, limit),
      formula: {
        revenue: 'SUM(wholesale_invoices.total) grouped by currency where status ≠ VOIDED',
        outstanding: 'invoice.total − invoice.paidAmount per invoice, grouped by currency',
        creditNotes: 'SUM(credit_notes.amount) grouped by inherited invoice currency',
        note: distinctCurrencies.size > 1
          ? 'Multiple currencies present — always use *ByCurrency summaries, never combined scalar totals.'
          : undefined,
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 3. REPAIR REVENUE REPORT
  //    Formula: revenue = SUM(repair_invoices.total) for non-VOIDED
  //             Parts cost = SUM(repairJobPart.unitCostSnapshot × quantity) where movementType=CONSUMPTION
  //    Filters: branchId, technicianId, status, date range
  // ─────────────────────────────────────────────────────────────────────────

  async repairReport(filter: RepairReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor, filter.branchId);

    const where = {
      ...bWhere,
      ...(filter.technicianId ? { technicianId: filter.technicianId } : {}),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { intakeAt: this.dateRange(filter.from, filter.to) }
        : {}),
    };

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.repairJob.count({ where }),
      this.prisma.repairJob.findMany({
        where,
        orderBy: { intakeAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true } },
          technician: { select: { firstName: true, lastName: true } },
          branch: { select: { name: true } },
          parts: { where: { movementType: 'CONSUMPTION' } },
          invoices: {
            where: { status: { not: 'VOIDED' } },
            select: {
              id: true,
              invoiceNumber: true,
              currency: true,
              status: true,
              partsTotal: true,
              labourCharge: true,
              total: true,
              paidAmount: true,
            },
          },
        },
      }),
    ]);

    const enriched = jobs.map((job) => {
      const jobCurrency = (job as { currency?: string | null }).currency ?? null;
      const partsConsumedCost = job.parts.reduce(
        (s, p) =>
          s.plus(
            new Decimal(String(p.unitCostSnapshot)).times(String(p.quantity)),
          ),
        new Decimal(0),
      );
      const partsCostByCurrency = sumByCurrency(
        job.parts,
        (p) => (p as { unitCostCurrency?: string | null }).unitCostCurrency ?? null,
        (p) => new Decimal(String(p.unitCostSnapshot)).times(String(p.quantity)),
      );

      const invoiceTotal = job.invoices.reduce(
        (s, inv) => s.plus(String(inv.total)),
        new Decimal(0),
      );
      const invoicePaid = job.invoices.reduce(
        (s, inv) => s.plus(String(inv.paidAmount)),
        new Decimal(0),
      );
      const invoiceOutstanding = invoiceTotal.minus(invoicePaid);

      return {
        id: job.id,
        jobNumber: job.jobNumber,
        currency: jobCurrency,
        status: job.status,
        deviceBrand: job.deviceBrand,
        deviceModel: job.deviceModel,
        intakeAt: job.intakeAt,
        completedAt: job.completedAt,
        customer: job.customer,
        technician: job.technician,
        branch: job.branch,
        labourCharge: String(job.labourCharge),
        partsConsumedCost: partsConsumedCost.toFixed(4),
        partsCostByCurrency,
        invoiceTotal: invoiceTotal.toFixed(4),
        invoicePaid: invoicePaid.toFixed(4),
        invoiceOutstanding: invoiceOutstanding.toFixed(4),
        invoices: job.invoices,
      };
    });

    const allInvoices = jobs.flatMap((j) =>
      j.invoices.map((inv) => ({
        ...inv,
        effectiveCurrency:
          (inv as { currency?: string | null }).currency ??
          (j as { currency?: string | null }).currency ??
          null,
      })),
    );
    const allConsumedParts = jobs.flatMap((j) => j.parts);

    const invoicedByCurrency = sumByCurrency(
      allInvoices,
      (inv) => inv.effectiveCurrency,
      (inv) => inv.total,
    );
    const paidByCurrency = sumByCurrency(
      allInvoices,
      (inv) => inv.effectiveCurrency,
      (inv) => inv.paidAmount,
    );
    const outstandingByCurrency = sumByCurrency(
      allInvoices,
      (inv) => inv.effectiveCurrency,
      (inv) => new Decimal(String(inv.total)).minus(String(inv.paidAmount)),
    );
    const labourByCurrency = sumByCurrency(enriched, (j) => j.currency, (j) => j.labourCharge);
    const partsCostByCurrency = sumByCurrency(
      allConsumedParts,
      (p) => (p as { unitCostCurrency?: string | null }).unitCostCurrency ?? null,
      (p) => new Decimal(String(p.unitCostSnapshot)).times(String(p.quantity)),
    );

    const distinctCurrencies = new Set([
      ...Object.keys(invoicedByCurrency),
      ...Object.keys(labourByCurrency),
      ...Object.keys(partsCostByCurrency),
    ]);
    const mixedCurrencies = distinctCurrencies.size > 1;

    const summary = {
      jobCount: enriched.length,
      invoiceCount: allInvoices.length,
      mixedCurrencies,
      invoicedByCurrency,
      revenueByCurrency: invoicedByCurrency,
      paidByCurrency,
      outstandingByCurrency,
      labourByCurrency,
      partsCostByCurrency,
      // Combined scalar totals are nulled whenever multiple currencies are present
      totalRevenue: mixedCurrencies
        ? null
        : enriched
            .reduce((s, j) => s.plus(j.invoiceTotal), new Decimal(0))
            .toFixed(4),
      totalPaid: mixedCurrencies
        ? null
        : allInvoices
            .reduce((s, inv) => s.plus(String(inv.paidAmount)), new Decimal(0))
            .toFixed(4),
      totalOutstanding: mixedCurrencies
        ? null
        : allInvoices
            .reduce(
              (s, inv) => s.plus(new Decimal(String(inv.total)).minus(String(inv.paidAmount))),
              new Decimal(0),
            )
            .toFixed(4),
      totalLabour: mixedCurrencies
        ? null
        : enriched
            .reduce((s, j) => s.plus(j.labourCharge), new Decimal(0))
            .toFixed(4),
      totalPartsCost: mixedCurrencies
        ? null
        : enriched
            .reduce((s, j) => s.plus(j.partsConsumedCost), new Decimal(0))
            .toFixed(4),
    };

    return {
      summary,
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        revenue: 'SUM(repair_invoices.total) grouped by currency where status ≠ VOIDED',
        paid: 'SUM(repair_invoices.paidAmount) grouped by currency',
        outstanding: 'invoice.total − invoice.paidAmount per invoice, grouped by currency',
        partsCost: 'SUM(unitCostSnapshot × quantity) grouped by unitCostCurrency for CONSUMPTION movements',
        note: distinctCurrencies.size > 1
          ? 'Multiple currencies present — always use *ByCurrency summaries, never combined scalar totals.'
          : undefined,
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 4. PURCHASE REPORT
  //    Formula: committed spend = SUM(purchase_order_items.agreedCost × orderedQty) per PO
  //    Filters: supplierId, branchId, status, date range
  // ─────────────────────────────────────────────────────────────────────────

  async purchaseReport(filter: PurchaseReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor, filter.branchId);

    const where = {
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...bWhere,
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { createdAt: this.dateRange(filter.from, filter.to) }
        : {}),
    };

    const [total, pos] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.count({ where }),
      this.prisma.purchaseOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true } },
          branch: { select: { name: true } },
          items: {
            include: {
              variant: {
                select: { sku: true, product: { select: { name: true } } },
              },
            },
          },
          receipts: {
            select: {
              receiptDate: true,
              items: { select: { acceptedQty: true, unitCost: true, costCurrency: true } },
            },
          },
        },
      }),
    ]);

    const enriched = pos.map((po) => {
      const poCurrency = (po as { currency?: string | null }).currency ?? null;
      const committedSpend = po.items.reduce(
        (s, i) =>
          s.plus(
            new Decimal(String(i.agreedCost)).times(String(i.orderedQty)),
          ),
        new Decimal(0),
      );
      const receiptItems = po.receipts.flatMap((r) =>
        r.items.map((ri) => ({
          ...ri,
          effectiveCurrency: (ri as { costCurrency?: string | null }).costCurrency ?? poCurrency,
        })),
      );
      const receivedValueByCurrency = sumByCurrency(
        receiptItems,
        (ri) => ri.effectiveCurrency,
        (ri) => new Decimal(String(ri.unitCost)).times(String(ri.acceptedQty)),
      );
      const poMixed = Object.keys(receivedValueByCurrency).length > 1;
      const receivedValue = poMixed
        ? null
        : receiptItems
            .reduce(
              (rs, ri) => rs.plus(new Decimal(String(ri.unitCost)).times(String(ri.acceptedQty))),
              new Decimal(0),
            )
            .toFixed(4);

      return {
        id: po.id,
        poNumber: po.poNumber,
        currency: poCurrency,
        status: po.status,
        createdAt: po.createdAt,
        expectedDate: po.expectedDate,
        supplier: po.supplier,
        branch: po.branch,
        committedSpend: committedSpend.toFixed(4),
        committedSpendByCurrency: sumByCurrency([po], () => poCurrency, () => committedSpend),
        receivedValue,
        receivedValueByCurrency,
        mixedCurrencies: poMixed,
        items: po.items,
      };
    });

    const allReceiptItems = pos.flatMap((po) => {
      const poCurrency = (po as { currency?: string | null }).currency ?? null;
      return po.receipts.flatMap((r) =>
        r.items.map((ri) => ({
          effectiveCurrency: (ri as { costCurrency?: string | null }).costCurrency ?? poCurrency,
          amount: new Decimal(String(ri.unitCost)).times(String(ri.acceptedQty)),
        })),
      );
    });

    const committedByCurrency = sumByCurrency(enriched, (p) => p.currency, (p) => p.committedSpend);
    const receivedByCurrency = sumByCurrency(allReceiptItems, (ri) => ri.effectiveCurrency, (ri) => ri.amount);
    const distinctCurrencies = new Set([
      ...Object.keys(committedByCurrency),
      ...Object.keys(receivedByCurrency),
    ]);
    const mixedCurrencies = distinctCurrencies.size > 1;

    const summary = {
      poCount: enriched.length,
      mixedCurrencies,
      committedByCurrency,
      receivedByCurrency,
      totalCommitted: mixedCurrencies
        ? null
        : enriched.reduce((s, p) => s.plus(p.committedSpend), new Decimal(0)).toFixed(4),
      totalReceived: mixedCurrencies
        ? null
        : allReceiptItems.reduce((s, ri) => s.plus(ri.amount), new Decimal(0)).toFixed(4),
    };

    return {
      summary,
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        committedSpend: 'SUM(agreedCost × orderedQty) grouped by purchaseOrder.currency (UNSPECIFIED if NULL)',
        receivedValue: 'SUM(unitCost × acceptedQty) grouped by receiptItem.costCurrency ?? purchaseOrder.currency',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 5. INVENTORY VALUATION REPORT
  //    Formula: valuation = onHandQty × variant.costPrice per balance row
  //    Filters: warehouseId, categoryId, lowStockOnly
  // ─────────────────────────────────────────────────────────────────────────

  async inventoryValuationReport(filter: InventoryReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 100;
    const whScope = await this.resolveWarehouseScope(actor, filter.warehouseId);

    const where = {
      ...whScope,
      ...(filter.categoryId
        ? { variant: { product: { categoryId: filter.categoryId } } }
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
              costPrice: true,
              costCurrency: true,
              priceCurrency: true,
              retailPrice: true,
              wholesalePrice: true,
              reorderPoint: true,
              attributes: true,
              product: {
                select: {
                  name: true,
                  category: { select: { name: true } },
                  brand: { select: { name: true } },
                },
              },
            },
          },
          warehouse: {
            select: { name: true, branch: { select: { name: true } } },
          },
        },
      }),
    ]);

    const enriched = balances.map((b) => {
      const onHand = new Decimal(String(b.onHandQty));
      const reserved = new Decimal(String(b.reservedQty));
      const repairResv = new Decimal(String(b.repairResvQty));
      const onlineResv = new Decimal(String((b as { onlineResvQty?: unknown }).onlineResvQty ?? '0'));
      const available = onHand.minus(reserved).minus(repairResv).minus(onlineResv);
      const cost = new Decimal(String(b.variant.costPrice));
      const retail = new Decimal(String(b.variant.retailPrice));

      return {
        variantId: b.variantId,
        sku: b.variant.sku,
        productName: b.variant.product.name,
        category: b.variant.product.category.name,
        brand: b.variant.product.brand.name,
        attributes: b.variant.attributes,
        warehouse: b.warehouse.name,
        branch: b.warehouse.branch.name,
        onHandQty: onHand.toFixed(4),
        reservedQty: reserved.toFixed(4),
        repairResvQty: repairResv.toFixed(4),
        onlineResvQty: onlineResv.toFixed(4),
        available: available.toFixed(4),
        costPrice: cost.toFixed(4),
        costCurrency:
          (b.variant as { costCurrency?: string | null; priceCurrency?: string | null }).costCurrency ??
          (b.variant as { priceCurrency?: string | null }).priceCurrency ??
          null,
        retailPrice: retail.toFixed(4),
        priceCurrency: (b.variant as { priceCurrency?: string | null }).priceCurrency ?? null,
        costValuation: onHand.times(cost).toFixed(4),
        retailValuation: onHand.times(retail).toFixed(4),
        isLowStock: available.lte(b.variant.reorderPoint),
        reorderPoint: b.variant.reorderPoint,
      };
    });

    // Apply lowStockOnly filter post-calculation
    const finalData = filter.lowStockOnly
      ? enriched.filter((e) => e.isLowStock)
      : enriched;

    const costValuationByCurrency = sumByCurrency(
      finalData,
      (e) => e.costCurrency,
      (e) => e.costValuation,
    );
    const retailValuationByCurrency = sumByCurrency(
      finalData,
      (e) => e.priceCurrency,
      (e) => e.retailValuation,
    );
    const mixedCurrencies =
      new Set([...Object.keys(costValuationByCurrency), ...Object.keys(retailValuationByCurrency)]).size > 1;
    const summary = {
      skuCount: finalData.length,
      costValuationByCurrency,
      retailValuationByCurrency,
      mixedCurrencies,
      totalCostValuation: mixedCurrencies
        ? null
        : finalData
            .reduce((s, e) => s.plus(e.costValuation), new Decimal(0))
            .toFixed(4),
      totalRetailValuation: mixedCurrencies
        ? null
        : finalData
            .reduce((s, e) => s.plus(e.retailValuation), new Decimal(0))
            .toFixed(4),
      lowStockCount: finalData.filter((e) => e.isLowStock).length,
    };

    return {
      summary,
      data: finalData,
      meta: buildMeta(total, page, limit),
      formula: {
        costValuation: 'onHandQty × variant.costPrice',
        retailValuation: 'onHandQty × variant.retailPrice',
        available: 'onHandQty − reservedQty − repairResvQty − onlineResvQty',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 6. STOCK MOVEMENT REPORT
  //    All ledger entries, filterable by variant/warehouse/type/date
  // ─────────────────────────────────────────────────────────────────────────

  async stockMovementReport(filter: StockMovementReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 100;
    const whScope = await this.resolveWarehouseScope(actor, filter.warehouseId);

    const where = {
      ...(filter.variantId ? { variantId: filter.variantId } : {}),
      ...whScope,
      ...(filter.movementType ? { movementType: filter.movementType as never } : {}),
      ...(filter.sourceType ? { sourceType: filter.sourceType } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { createdAt: this.dateRange(filter.from, filter.to) }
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
            select: { sku: true, product: { select: { name: true } } },
          },
          warehouse: { select: { name: true } },
        },
      }),
    ]);

    return {
      data: movements,
      meta: buildMeta(total, page, limit),
      formula: {
        ledger: 'Append-only stock_movements table — every quantity change since system start',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 7. CUSTOMER REPORT
  //    Shows customer activity: total sales revenue, outstanding wholesale balance
  // ─────────────────────────────────────────────────────────────────────────

  async customerReport(filter: CustomerReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor);

    const where = {
      isActive: true,
      isWalkIn: false,
      ...(filter.type ? { type: filter.type as never } : {}),
    };

    const [total, customers] = await this.prisma.$transaction([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          creditLimits: {
            select: { currency: true, creditLimit: true, paymentTermDays: true },
            orderBy: { currency: 'asc' },
          },
          _count: {
            select: { sales: true, salesOrders: true, repairJobs: true },
          },
        },
      }),
    ]);

    // For each customer, compute strictly currency-separated totals from their transactions
    const enriched = await Promise.all(
      customers.map(async (c) => {
        const [retailSales, wholesaleOutstanding] = await Promise.all([
          this.prisma.sale.findMany({
            where: { customerId: c.id, status: 'COMPLETED', ...bWhere },
            select: { total: true, currency: true },
          }),
          this.prisma.wholesaleInvoice.findMany({
            where: {
              customerId: c.id,
              status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
              ...(bWhere.branchId ? { order: { branchId: bWhere.branchId } } : {}),
            },
            select: {
              total: true,
              paidAmount: true,
              currency: true,
              order: { select: { currency: true } },
            },
          }),
        ]);

        const retailRevenueByCurrency = sumByCurrency(
          retailSales,
          (s) => (s as { currency?: string | null }).currency ?? null,
          (s) => s.total,
        );
        const wholesaleOutstandingByCurrency = sumByCurrency(
          wholesaleOutstanding,
          (inv) =>
            (inv as { currency?: string | null }).currency ??
            (inv as { order?: { currency?: string | null } }).order?.currency ??
            null,
          (inv) => new Decimal(String(inv.total)).minus(String(inv.paidAmount)),
        );
        const distinctRetail = Object.keys(retailRevenueByCurrency);
        const distinctWs = Object.keys(wholesaleOutstandingByCurrency);
        const mixedCurrencies = new Set([...distinctRetail, ...distinctWs]).size > 1;

        const retailTotal =
          distinctRetail.length > 1
            ? null
            : retailSales.reduce((s, r) => s.plus(String(r.total)), new Decimal(0)).toFixed(4);
        const outstanding =
          distinctWs.length > 1
            ? null
            : wholesaleOutstanding
                .reduce(
                  (s, inv) => s.plus(new Decimal(String(inv.total)).minus(String(inv.paidAmount))),
                  new Decimal(0),
                )
                .toFixed(4);

        return {
          id: c.id,
          name: c.name,
          type: c.type,
          phone: c.phone,
          email: c.email,
          priceTier: c.priceTier,
          creditLimit: String(c.creditLimit),
          creditCurrency: (c as { creditCurrency?: string | null }).creditCurrency ?? null,
          creditLimits: (c as { creditLimits?: Array<{ currency: string; creditLimit: unknown; paymentTermDays: number }> }).creditLimits ?? [],
          saleCount: c._count.sales,
          orderCount: c._count.salesOrders,
          repairCount: c._count.repairJobs,
          mixedCurrencies,
          retailRevenueByCurrency,
          wholesaleOutstandingByCurrency,
          totalRetailRevenue: retailTotal,
          wholesaleOutstanding: outstanding,
        };
      }),
    );

    return {
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        retailRevenue: 'SUM(sales.total) grouped by sale.currency where status = COMPLETED',
        wholesaleOutstanding: 'SUM(invoice.total − invoice.paidAmount) grouped by invoice.currency for open invoices',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 8. SUPPLIER REPORT
  //    Shows supplier activity: total POs, received value, outstanding payables
  // ─────────────────────────────────────────────────────────────────────────

  async supplierReport(filter: SupplierReportFilterDto, actor?: UserPayload) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const bWhere = branchIdWhere(actor);

    const [total, suppliers] = await this.prisma.$transaction([
      this.prisma.supplier.count({ where: { isActive: true } }),
      this.prisma.supplier.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: { select: { purchaseOrders: true, supplierInvoices: true } },
        },
      }),
    ]);

    const allOpenPayables: Array<{ currency: string | null; amount: Decimal }> = [];
    const enriched = await Promise.all(
      suppliers.map(async (s) => {
        const payables = await this.prisma.supplierInvoice.findMany({
          where: {
            supplierId: s.id,
            status: { in: ['UNPAID', 'PARTIAL'] },
            ...(bWhere.branchId ? { purchaseOrder: { branchId: bWhere.branchId } } : {}),
          },
          select: { amount: true, paidAmount: true, currency: true },
        });

        for (const inv of payables) {
          allOpenPayables.push({
            currency: (inv as { currency?: string | null }).currency ?? null,
            amount: new Decimal(String(inv.amount)).minus(String(inv.paidAmount)),
          });
        }

        const outstandingPayablesByCurrency = sumByCurrency(
          payables,
          (inv) => (inv as { currency?: string | null }).currency ?? null,
          (inv) => new Decimal(String(inv.amount)).minus(String(inv.paidAmount)),
        );
        const mixedCurrencies = Object.keys(outstandingPayablesByCurrency).length > 1;
        const outstanding = mixedCurrencies
          ? null
          : payables
              .reduce(
                (sum, inv) => sum.plus(new Decimal(String(inv.amount)).minus(String(inv.paidAmount))),
                new Decimal(0),
              )
              .toFixed(4);

        return {
          id: s.id,
          name: s.name,
          phone: s.phone,
          email: s.email,
          paymentTermDays: s.paymentTermDays,
          poCount: s._count.purchaseOrders,
          invoiceCount: s._count.supplierInvoices,
          mixedCurrencies,
          outstandingPayablesByCurrency,
          outstandingPayables: outstanding,
        };
      }),
    );

    const totalPayablesByCurrency = sumByCurrency(allOpenPayables, (p) => p.currency, (p) => p.amount);
    const summaryMixed = Object.keys(totalPayablesByCurrency).length > 1;

    return {
      summary: {
        supplierCount: enriched.length,
        mixedCurrencies: summaryMixed,
        outstandingPayablesByCurrency: totalPayablesByCurrency,
        totalOutstandingPayables: summaryMixed
          ? null
          : allOpenPayables.reduce((s, p) => s.plus(p.amount), new Decimal(0)).toFixed(4),
      },
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        outstandingPayables: 'SUM(supplierInvoice.amount − paidAmount) grouped by supplierInvoice.currency for UNPAID/PARTIAL invoices',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 9. PROFITABILITY REPORT (ESTIMATE)
  //    Covers all three operations in a single date range, strictly separated
  //    by currency (ETB / USD / UNSPECIFIED). Never sums or subtracts across currencies.
  // ─────────────────────────────────────────────────────────────────────────

  async profitabilityReport(
    from?: string,
    to?: string,
    branchId?: string,
    actor?: UserPayload,
  ) {
    const dateFilter = this.dateRange(from, to);
    const bWhere = branchIdWhere(actor, branchId);

    const [
      retailSales,
      wholesaleInvoices,
      repairInvoices,
      repairParts,
    ] = await Promise.all([
      this.prisma.sale.findMany({
        where: {
          status: 'COMPLETED',
          ...(dateFilter ? { completedAt: dateFilter } : {}),
          ...bWhere,
        },
        include: {
          items: { include: { variant: { select: { costPrice: true, costCurrency: true } } } },
        },
      }),
      this.prisma.wholesaleInvoice.findMany({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
          ...(bWhere.branchId ? { order: { branchId: bWhere.branchId } } : {}),
        },
        include: {
          items: true,
          order: { select: { currency: true } },
        },
      }),
      this.prisma.repairInvoice.findMany({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
          ...(bWhere.branchId ? { repairJob: { branchId: bWhere.branchId } } : {}),
        },
        select: {
          total: true,
          partsTotal: true,
          labourCharge: true,
          currency: true,
          repairJob: { select: { currency: true } },
        },
      }),
      this.prisma.repairJobPart.findMany({
        where: {
          movementType: 'CONSUMPTION',
          ...(dateFilter ? { recordedAt: dateFilter } : {}),
          ...(bWhere.branchId ? { repairJob: { branchId: bWhere.branchId } } : {}),
        },
        select: {
          quantity: true,
          unitCostSnapshot: true,
          unitCostCurrency: true,
          repairJob: { select: { currency: true } },
        },
      }),
    ]);

    const addBucket = (map: Map<string, Decimal>, rawCur: string | null | undefined, amt: Decimal) => {
      const k = rawCur === 'ETB' || rawCur === 'USD' ? rawCur : 'UNSPECIFIED';
      map.set(k, (map.get(k) ?? new Decimal(0)).plus(amt));
    };
    const toRecord = (map: Map<string, Decimal>): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const [k, v] of map.entries()) out[k] = v.toFixed(4);
      return out;
    };

    // Retail calculations (historical unitCostSnapshot first, fallback to variant.costPrice for legacy rows)
    const retailRevMap = new Map<string, Decimal>();
    const retailCogsMap = new Map<string, Decimal>();
    let retailUnmatchedCostLines = 0;
    let retailLegacyCostProxyCount = 0;
    for (const sale of retailSales) {
      const saleCur = (sale as { currency?: string | null }).currency ?? null;
      addBucket(retailRevMap, saleCur, new Decimal(String(sale.total)));
      for (const item of sale.items) {
        const snapCost = (item as { unitCostSnapshot?: unknown }).unitCostSnapshot;
        const snapCur = (item as { costCurrency?: string | null }).costCurrency ?? null;
        const hasSnapshot = snapCost !== undefined && snapCost !== null;
        if (!hasSnapshot) retailLegacyCostProxyCount++;
        const unitCost = hasSnapshot
          ? new Decimal(String(snapCost))
          : new Decimal(String(item.variant.costPrice));
        const costCur = hasSnapshot
          ? snapCur
          : ((item.variant as { costCurrency?: string | null }).costCurrency ?? null);
        const lineCost = unitCost.times(String(item.quantity));
        if (saleCur && costCur && saleCur !== costCur) {
          retailUnmatchedCostLines++;
          continue; // Never subtract cross-currency COGS from revenue
        }
        addBucket(retailCogsMap, costCur ?? saleCur, lineCost);
      }
    }

    // Wholesale calculations (historical unitCostSnapshot when available)
    const wsRevMap = new Map<string, Decimal>();
    const wsCogsMap = new Map<string, Decimal>();
    let wsMissingCostSnapshotLines = 0;
    let wsUnmatchedCostLines = 0;
    for (const inv of wholesaleInvoices) {
      const invCur =
        (inv as { currency?: string | null }).currency ??
        (inv as { order?: { currency?: string | null } }).order?.currency ??
        null;
      addBucket(wsRevMap, invCur, new Decimal(String(inv.total)));
      for (const item of inv.items) {
        const snapCost = (item as { unitCostSnapshot?: unknown }).unitCostSnapshot;
        const snapCur = (item as { costCurrency?: string | null }).costCurrency ?? null;
        if (snapCost === undefined || snapCost === null) {
          wsMissingCostSnapshotLines++;
          continue;
        }
        if (invCur && snapCur && invCur !== snapCur) {
          wsUnmatchedCostLines++;
          continue;
        }
        addBucket(wsCogsMap, snapCur ?? invCur, new Decimal(String(snapCost)).times(String(item.quantity)));
      }
    }

    // Repair calculations
    const repairRevMap = new Map<string, Decimal>();
    const repairLabourMap = new Map<string, Decimal>();
    const repairPartsMap = new Map<string, Decimal>();
    let repairUnmatchedCostLines = 0;
    for (const inv of repairInvoices) {
      const invCur =
        (inv as { currency?: string | null }).currency ??
        (inv as { repairJob?: { currency?: string | null } }).repairJob?.currency ??
        null;
      addBucket(repairRevMap, invCur, new Decimal(String(inv.total)));
      addBucket(repairLabourMap, invCur, new Decimal(String(inv.labourCharge)));
    }
    for (const part of repairParts) {
      const partCur = (part as { unitCostCurrency?: string | null }).unitCostCurrency ?? null;
      const jobCur = (part as { repairJob?: { currency?: string | null } }).repairJob?.currency ?? null;
      if (jobCur && partCur && jobCur !== partCur) {
        repairUnmatchedCostLines++;
        continue;
      }
      addBucket(repairPartsMap, partCur ?? jobCur, new Decimal(String(part.unitCostSnapshot)).times(String(part.quantity)));
    }

    const computeMarginMap = (revMap: Map<string, Decimal>, costMap: Map<string, Decimal>) => {
      const keys = new Set([...revMap.keys(), ...costMap.keys()]);
      const out = new Map<string, Decimal>();
      for (const k of keys) {
        out.set(k, (revMap.get(k) ?? new Decimal(0)).minus(costMap.get(k) ?? new Decimal(0)));
      }
      return out;
    };

    const retailMarginMap = computeMarginMap(retailRevMap, retailCogsMap);
    const wsMarginMap = computeMarginMap(wsRevMap, wsCogsMap);
    const repairMarginMap = computeMarginMap(repairRevMap, repairPartsMap);

    const combinedRevMap = new Map<string, Decimal>();
    const combinedCogsMap = new Map<string, Decimal>();
    for (const m of [retailRevMap, wsRevMap, repairRevMap]) {
      for (const [k, v] of m.entries()) addBucket(combinedRevMap, k === 'UNSPECIFIED' ? null : k, v);
    }
    for (const m of [retailCogsMap, wsCogsMap, repairPartsMap]) {
      for (const [k, v] of m.entries()) addBucket(combinedCogsMap, k === 'UNSPECIFIED' ? null : k, v);
    }
    const combinedMarginMap = computeMarginMap(combinedRevMap, combinedCogsMap);
    const grossMarginPctByCurrency: Record<string, string> = {};
    for (const [k, margin] of combinedMarginMap.entries()) {
      const rev = combinedRevMap.get(k) ?? new Decimal(0);
      grossMarginPctByCurrency[k] = rev.gt(0) ? margin.div(rev).times(100).toFixed(2) : '0.00';
    }

    const allKeys = new Set([...combinedRevMap.keys(), ...combinedCogsMap.keys()]);
    const mixedCurrencies = allKeys.size > 1;
    const hasUnclassifiedCurrency = allKeys.has('UNSPECIFIED');

    const singleRev = (m: Map<string, Decimal>) =>
      mixedCurrencies ? null : [...m.values()].reduce((s, v) => s.plus(v), new Decimal(0)).toFixed(4);
    const singleTotalRev = mixedCurrencies ? null : [...combinedRevMap.values()].reduce((s, v) => s.plus(v), new Decimal(0)).toFixed(4);
    const singleTotalCogs = mixedCurrencies ? null : [...combinedCogsMap.values()].reduce((s, v) => s.plus(v), new Decimal(0)).toFixed(4);
    const singleGrossMargin = mixedCurrencies ? null : [...combinedMarginMap.values()].reduce((s, v) => s.plus(v), new Decimal(0)).toFixed(4);
    const singlePct = mixedCurrencies
      ? null
      : singleTotalRev && new Decimal(singleTotalRev).gt(0) && singleGrossMargin
        ? new Decimal(singleGrossMargin).div(singleTotalRev).times(100).toFixed(2)
        : '0.00';

    return {
      period: { from: from ?? 'all-time', to: to ?? 'all-time' },
      mixedCurrencies,
      hasUnclassifiedCurrency,
      retail: {
        revenueByCurrency: toRecord(retailRevMap),
        cogsByCurrency: toRecord(retailCogsMap),
        grossMarginByCurrency: toRecord(retailMarginMap),
        unmatchedCostLines: retailUnmatchedCostLines,
        usedLegacyCostProxyCount: retailLegacyCostProxyCount,
        revenue: singleRev(retailRevMap),
        cogs: singleRev(retailCogsMap),
        grossMargin: singleRev(retailMarginMap),
        saleCount: retailSales.length,
      },
      wholesale: {
        revenueByCurrency: toRecord(wsRevMap),
        cogsByCurrency: toRecord(wsCogsMap),
        grossMarginByCurrency: toRecord(wsMarginMap),
        missingCostSnapshotLines: wsMissingCostSnapshotLines,
        unmatchedCostLines: wsUnmatchedCostLines,
        revenue: singleRev(wsRevMap),
        invoiceCount: wholesaleInvoices.length,
      },
      repair: {
        revenueByCurrency: toRecord(repairRevMap),
        labourByCurrency: toRecord(repairLabourMap),
        partsCostByCurrency: toRecord(repairPartsMap),
        grossMarginByCurrency: toRecord(repairMarginMap),
        unmatchedCostLines: repairUnmatchedCostLines,
        revenue: singleRev(repairRevMap),
        labour: singleRev(repairLabourMap),
        partsCost: singleRev(repairPartsMap),
        grossMargin: singleRev(repairMarginMap),
        invoiceCount: repairInvoices.length,
      },
      combined: {
        revenueByCurrency: toRecord(combinedRevMap),
        cogsByCurrency: toRecord(combinedCogsMap),
        grossMarginByCurrency: toRecord(combinedMarginMap),
        grossMarginPctByCurrency,
        totalRevenue: singleTotalRev,
        totalCOGS: singleTotalCogs,
        grossMargin: singleGrossMargin,
        grossMarginPct: singlePct,
      },
      disclaimer:
        'Gross margin is an estimate separated by currency (ETB / USD / UNSPECIFIED). Cross-currency COGS lines are excluded rather than converted. Legacy lines without unitCostSnapshot use current costPrice (retail) or are excluded (wholesale) until OD-005 costing method confirmation.',
      formula: {
        retailCOGS: 'SUM(sale_items.unitCostSnapshot ?? variant.costPrice × quantity) where costCurrency matches sale.currency',
        wholesaleCOGS: 'SUM(wholesale_invoice_items.unitCostSnapshot × quantity) where costCurrency matches invoice.currency',
        repairCOGS: 'SUM(repair_job_parts.unitCostSnapshot × quantity) where movementType=CONSUMPTION and currencies match',
        grossMargin: 'revenue[currency] − COGS[currency]',
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 10. PAYMENT AND OUTSTANDING BALANCE REPORT
  //     Wholesale receivables + supplier payables separated strictly by currency
  // ─────────────────────────────────────────────────────────────────────────

  async paymentBalancesReport(
    from?: string,
    to?: string,
    branchId?: string,
    actor?: UserPayload,
  ) {
    const dateFilter = this.dateRange(from, to);
    const bWhere = branchIdWhere(actor, branchId);

    const [receivables, payables] = await Promise.all([
      this.prisma.wholesaleInvoice.findMany({
        where: {
          status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
          ...(bWhere.branchId ? { order: { branchId: bWhere.branchId } } : {}),
        },
        include: {
          order: { select: { currency: true, customer: { select: { name: true } } } },
          payments: { select: { amount: true, currency: true, paidAt: true, method: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.supplierInvoice.findMany({
        where: {
          status: { in: ['UNPAID', 'PARTIAL'] },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(bWhere.branchId ? { purchaseOrder: { branchId: bWhere.branchId } } : {}),
        },
        include: {
          supplier: { select: { name: true } },
          payments: { select: { amount: true, currency: true, paidAt: true, method: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
    ]);

    const getRecCur = (inv: (typeof receivables)[number]) =>
      (inv as { currency?: string | null }).currency ?? inv.order?.currency ?? null;
    const getPayCur = (inv: (typeof payables)[number]) =>
      (inv as { currency?: string | null }).currency ?? null;

    const receivablesByCurrency = sumByCurrency(
      receivables,
      getRecCur,
      (inv) => new Decimal(String(inv.total)).minus(String(inv.paidAmount)),
    );
    const payablesByCurrency = sumByCurrency(
      payables,
      getPayCur,
      (inv) => new Decimal(String(inv.amount)).minus(String(inv.paidAmount)),
    );

    const allCurrencies = new Set([
      ...Object.keys(receivablesByCurrency),
      ...Object.keys(payablesByCurrency),
    ]);
    const mixedCurrencies = allCurrencies.size > 1;
    const netPositionByCurrency: Record<string, string> = {};
    for (const k of allCurrencies) {
      netPositionByCurrency[k] = new Decimal(receivablesByCurrency[k] ?? '0')
        .minus(payablesByCurrency[k] ?? '0')
        .toFixed(4);
    }

    const totalReceivable = mixedCurrencies
      ? null
      : receivables
          .reduce((s, inv) => s.plus(new Decimal(String(inv.total)).minus(String(inv.paidAmount))), new Decimal(0))
          .toFixed(4);
    const totalPayable = mixedCurrencies
      ? null
      : payables
          .reduce((s, inv) => s.plus(new Decimal(String(inv.amount)).minus(String(inv.paidAmount))), new Decimal(0))
          .toFixed(4);
    const netPosition =
      mixedCurrencies || totalReceivable === null || totalPayable === null
        ? null
        : new Decimal(totalReceivable).minus(totalPayable).toFixed(4);

    return {
      mixedCurrencies,
      receivables: {
        count: receivables.length,
        outstandingByCurrency: receivablesByCurrency,
        totalOutstanding: totalReceivable,
        items: receivables.map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
          currency: getRecCur(inv),
          customer: inv.order.customer.name,
          total: String(inv.total),
          paid: String(inv.paidAmount),
          outstanding: new Decimal(String(inv.total))
            .minus(String(inv.paidAmount))
            .toFixed(4),
          dueDate: inv.dueDate,
          status: inv.status,
          isOverdue: inv.dueDate ? inv.dueDate < new Date() : false,
        })),
      },
      payables: {
        count: payables.length,
        outstandingByCurrency: payablesByCurrency,
        totalOutstanding: totalPayable,
        items: payables.map((inv) => ({
          invoiceRef: inv.invoiceRef,
          currency: getPayCur(inv),
          supplier: inv.supplier.name,
          amount: String(inv.amount),
          paid: String(inv.paidAmount),
          outstanding: new Decimal(String(inv.amount))
            .minus(String(inv.paidAmount))
            .toFixed(4),
          dueDate: inv.dueDate,
          status: inv.status,
        })),
      },
      netPositionByCurrency,
      netPosition,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 11. AUDIT LOG REPORT
  //     Read from the immutable audit_logs table
  // ─────────────────────────────────────────────────────────────────────────

  async auditReport(filter: AuditReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      ...(filter.actorId ? { actorId: filter.actorId } : {}),
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.action ? { action: { contains: filter.action, mode: 'insensitive' as const } } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { createdAt: this.dateRange(filter.from, filter.to) }
        : {}),
    };

    const [total, entries] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          actorEmail: true,
          action: true,
          entityType: true,
          entityId: true,
          afterData: true,
          ipAddress: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      data: entries,
      meta: buildMeta(total, page, limit),
      note: 'Audit log is append-only and immutable — no entry can be deleted or modified.',
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 12. DASHBOARD ANALYTICS
  //     Returns KPI cards for the role-aware dashboard.
  //     All values come from real backend queries. No hardcoded numbers.
  // ─────────────────────────────────────────────────────────────────────────

  async dashboardSummary(
    branchId?: string,
    from?: string,
    to?: string,
    actor?: UserPayload,
  ) {
    const dateFilter = this.dateRange(from, to);

    // 1. Resolve authorized branch scope
    const isGlobal = !actor || actor.isGlobalScope;
    const assignedBranchIds = actor?.assignedBranchIds ?? [];
    let branchIds: string[] | undefined;

    if (branchId) {
      if (!isGlobal && !assignedBranchIds.includes(branchId)) {
        throw new ForbiddenException(
          'You do not have access to view metrics for the requested branch',
        );
      }
      branchIds = [branchId];
    } else if (!isGlobal) {
      branchIds = assignedBranchIds;
    }

    const branchWhere =
      branchIds === undefined
        ? {}
        : branchIds.length === 1
          ? { branchId: branchIds[0] }
          : { branchId: { in: branchIds } };

    // 2. Resolve per-KPI permissions (when actor is provided)
    const hasPerm = (perm: string) => {
      if (!actor) return true;
      const perms = actor.permissions ?? [];
      return perms.includes('*') || perms.includes(perm);
    };

    const canSales = hasPerm('sales:read');
    const canWholesale = hasPerm('wholesale:read');
    const canRepair = hasPerm('repair:read');
    const canInventory = hasPerm('inventory:read');
    const canProducts = hasPerm('products:read');
    const canCustomers = hasPerm('customers:read');
    const canFinance = hasPerm('reports:finance');

    const emptyAgg = {
      _sum: { total: '0', paidAmount: '0' },
      _count: { id: 0 },
    };

    const hasNoBranchAccess = branchIds !== undefined && branchIds.length === 0;

    const [
      retailSaleAgg,
      wholesaleInvoiceAgg,
      repairInvoiceAgg,
      openRepairJobs,
      lowStockCount,
      overdueInvoiceAgg,
      activeProductCount,
      activeCustomerCount,
    ] = await Promise.all([
      // Retail revenue
      !canSales || hasNoBranchAccess
        ? Promise.resolve(emptyAgg)
        : this.prisma.sale.aggregate({
            where: {
              status: 'COMPLETED',
              ...branchWhere,
              ...(dateFilter ? { completedAt: dateFilter } : {}),
            },
            _sum: { total: true },
            _count: { id: true },
          }),

      // Wholesale invoiced (branch-scoped via sales order)
      !canWholesale || hasNoBranchAccess
        ? Promise.resolve(emptyAgg)
        : this.prisma.wholesaleInvoice.aggregate({
            where: {
              status: { not: 'VOIDED' },
              ...(branchIds !== undefined ? { order: branchWhere } : {}),
              ...(dateFilter ? { issuedAt: dateFilter } : {}),
            },
            _sum: { total: true },
            _count: { id: true },
          }),

      // Repair revenue (branch-scoped via repair job)
      !canRepair || hasNoBranchAccess
        ? Promise.resolve(emptyAgg)
        : this.prisma.repairInvoice.aggregate({
            where: {
              status: { not: 'VOIDED' },
              ...(branchIds !== undefined ? { repairJob: branchWhere } : {}),
              ...(dateFilter ? { issuedAt: dateFilter } : {}),
            },
            _sum: { total: true },
            _count: { id: true },
          }),

      // Open repair jobs (not closed/cancelled)
      !canRepair || hasNoBranchAccess
        ? Promise.resolve(0)
        : this.prisma.repairJob.count({
            where: {
              status: { notIn: ['COLLECTED', 'CANCELLED'] },
              ...branchWhere,
            },
          }),

      // Low-stock items (branch-scoped via warehouse)
      !canInventory || hasNoBranchAccess
        ? Promise.resolve([{ count: BigInt(0) }])
        : branchIds === undefined
          ? this.prisma.$queryRaw<[{ count: bigint }]>`
              SELECT COUNT(*) AS count
              FROM stock_balances sb
              JOIN product_variants pv ON sb."variantId" = pv.id
              WHERE (sb."onHandQty" - sb."reservedQty" - sb."repairResvQty" - sb."onlineResvQty") <= pv."reorderPoint"
            `
          : this.prisma.$queryRaw<[{ count: bigint }]>`
              SELECT COUNT(*) AS count
              FROM stock_balances sb
              JOIN product_variants pv ON sb."variantId" = pv.id
              JOIN warehouses w ON sb."warehouseId" = w.id
              WHERE w."branchId" IN (${Prisma.join(branchIds)})
                AND (sb."onHandQty" - sb."reservedQty" - sb."repairResvQty" - sb."onlineResvQty") <= pv."reorderPoint"
            `,

      // Overdue wholesale invoices (financial permission + branch-scoped via order)
      !canFinance || hasNoBranchAccess
        ? Promise.resolve(emptyAgg)
        : this.prisma.wholesaleInvoice.aggregate({
            where: {
              status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
              dueDate: { lt: new Date() },
              ...(branchIds !== undefined ? { order: branchWhere } : {}),
            },
            _sum: { total: true, paidAmount: true },
            _count: { id: true },
          }),

      // Active product variants (shared catalog)
      !canProducts
        ? Promise.resolve(0)
        : this.prisma.productVariant.count({ where: { isActive: true } }),

      // Active customers (shared customer base)
      !canCustomers
        ? Promise.resolve(0)
        : this.prisma.customer.count({ where: { isActive: true, isWalkIn: false } }),
    ]);

    const kpis: Record<string, unknown> = {};
    const visibleKpis: string[] = [];

    const toCurrencyMap = (
      rows: Array<{ currency: string | null; _sum: { total: unknown } }>,
    ): Record<string, string> => {
      const map: Record<string, string> = {};
      for (const r of rows) {
        const key = r.currency === 'ETB' || r.currency === 'USD' ? r.currency : 'UNSPECIFIED';
        const prev = new Decimal(map[key] ?? '0');
        map[key] = prev.plus(String(r._sum.total ?? '0')).toFixed(4);
      }
      return map;
    };

    const mergeCurrencyMaps = (
      ...maps: Array<Record<string, string> | undefined>
    ): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const m of maps) {
        if (!m) continue;
        for (const [k, v] of Object.entries(m)) {
          out[k] = new Decimal(out[k] ?? '0').plus(v).toFixed(4);
        }
      }
      return out;
    };

    let retailByCur: Record<string, string> | undefined;
    let wholesaleByCur: Record<string, string> | undefined;
    let repairByCur: Record<string, string> | undefined;

    if (canSales) {
      kpis.retailSaleCount = retailSaleAgg._count.id;
      if (!hasNoBranchAccess && typeof this.prisma.sale.groupBy === 'function') {
        const grouped = await this.prisma.sale.groupBy({
          by: ['currency'],
          where: {
            status: 'COMPLETED',
            ...branchWhere,
            ...(dateFilter ? { completedAt: dateFilter } : {}),
          },
          _sum: { total: true },
        });
        retailByCur = toCurrencyMap(grouped as Array<{ currency: string | null; _sum: { total: unknown } }>);
        kpis.retailRevenueByCurrency = retailByCur;
      }
      const retailMixed = retailByCur ? Object.keys(retailByCur).length > 1 : false;
      kpis.retailRevenue = retailMixed ? null : String(retailSaleAgg._sum.total ?? '0');
      visibleKpis.push('retailRevenue');
    }

    if (canWholesale) {
      kpis.wholesaleInvoiceCount = wholesaleInvoiceAgg._count.id;
      if (!hasNoBranchAccess && typeof this.prisma.wholesaleInvoice.groupBy === 'function') {
        const grouped = await this.prisma.wholesaleInvoice.groupBy({
          by: ['currency'],
          where: {
            status: { not: 'VOIDED' },
            ...(branchIds !== undefined ? { order: branchWhere } : {}),
            ...(dateFilter ? { issuedAt: dateFilter } : {}),
          },
          _sum: { total: true },
        });
        wholesaleByCur = toCurrencyMap(grouped as Array<{ currency: string | null; _sum: { total: unknown } }>);
        kpis.wholesaleRevenueByCurrency = wholesaleByCur;
      }
      const wsMixed = wholesaleByCur ? Object.keys(wholesaleByCur).length > 1 : false;
      kpis.wholesaleRevenue = wsMixed ? null : String(wholesaleInvoiceAgg._sum.total ?? '0');
      visibleKpis.push('wholesaleRevenue');
    }

    if (canRepair) {
      kpis.repairInvoiceCount = repairInvoiceAgg._count.id;
      kpis.openRepairJobs = openRepairJobs;
      if (!hasNoBranchAccess && typeof this.prisma.repairInvoice.groupBy === 'function') {
        const grouped = await this.prisma.repairInvoice.groupBy({
          by: ['currency'],
          where: {
            status: { not: 'VOIDED' },
            ...(branchIds !== undefined ? { repairJob: branchWhere } : {}),
            ...(dateFilter ? { issuedAt: dateFilter } : {}),
          },
          _sum: { total: true },
        });
        repairByCur = toCurrencyMap(grouped as Array<{ currency: string | null; _sum: { total: unknown } }>);
        kpis.repairRevenueByCurrency = repairByCur;
      }
      const repairMixed = repairByCur ? Object.keys(repairByCur).length > 1 : false;
      kpis.repairRevenue = repairMixed ? null : String(repairInvoiceAgg._sum.total ?? '0');
      visibleKpis.push('repairRevenue', 'openRepairJobs');
    }

    // Only expose combined total revenue when authorized for finance or all 3 revenue channels
    if (canFinance || (canSales && canWholesale && canRepair)) {
      const merged = mergeCurrencyMaps(retailByCur, wholesaleByCur, repairByCur);
      const totalMixed = Object.keys(merged).length > 1;
      if (Object.keys(merged).length > 0) {
        kpis.totalRevenueByCurrency = merged;
      }
      kpis.mixedCurrencies = totalMixed;
      kpis.totalRevenue = totalMixed
        ? null
        : new Decimal(String(retailSaleAgg._sum.total ?? '0'))
            .plus(String(wholesaleInvoiceAgg._sum.total ?? '0'))
            .plus(String(repairInvoiceAgg._sum.total ?? '0'))
            .toFixed(4);
      visibleKpis.push('totalRevenue');
    }

    if (canInventory) {
      kpis.lowStockItemCount = Number(
        (lowStockCount as Array<{ count: bigint }>)[0]?.count ?? 0,
      );
      visibleKpis.push('lowStockItemCount');
    }

    if (canFinance) {
      kpis.overdueInvoiceCount = overdueInvoiceAgg._count.id;
      let overdueByCur: Record<string, string> | undefined;
      if (!hasNoBranchAccess && typeof this.prisma.wholesaleInvoice.groupBy === 'function') {
        const groupedOverdue = await this.prisma.wholesaleInvoice.groupBy({
          by: ['currency'],
          where: {
            status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
            dueDate: { lt: new Date() },
            ...(branchIds !== undefined ? { order: branchWhere } : {}),
          },
          _sum: { total: true, paidAmount: true },
        });
        overdueByCur = {};
        for (const r of groupedOverdue as Array<{
          currency: string | null;
          _sum: { total: unknown; paidAmount: unknown };
        }>) {
          const key = r.currency === 'ETB' || r.currency === 'USD' ? r.currency : 'UNSPECIFIED';
          const delta = new Decimal(String(r._sum.total ?? '0')).minus(String(r._sum.paidAmount ?? '0'));
          overdueByCur[key] = new Decimal(overdueByCur[key] ?? '0').plus(delta).toFixed(4);
        }
        kpis.overdueOutstandingByCurrency = overdueByCur;
      }
      const overdueMixed = overdueByCur ? Object.keys(overdueByCur).length > 1 : false;
      kpis.overdueOutstanding = overdueMixed
        ? null
        : new Decimal(String(overdueInvoiceAgg._sum.total ?? '0'))
            .minus(String(overdueInvoiceAgg._sum.paidAmount ?? '0'))
            .toFixed(4);
      visibleKpis.push('overdueInvoiceCount');
    }

    if (canProducts) {
      kpis.activeProductVariants = activeProductCount;
      visibleKpis.push('activeProductVariants');
    }

    if (canCustomers) {
      kpis.activeCustomers = activeCustomerCount;
      visibleKpis.push('activeCustomers');
    }

    return {
      period: { from: from ?? 'all-time', to: to ?? 'all-time' },
      scope: {
        type: isGlobal ? 'global' : 'branch',
        branchIds: branchIds ?? 'all',
      },
      visibleKpis,
      kpis,
      dataSource: 'Live database aggregations — no cached or hardcoded values',
    };
  }
}
