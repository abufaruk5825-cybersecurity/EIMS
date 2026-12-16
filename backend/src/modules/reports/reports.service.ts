/**
 * EIMS Reports Service
 *
 * All reports read from real database rows — no hardcoded figures.
 * Each method documents its formula and filter behaviour inline.
 *
 * COSTING NOTE: Gross margin uses the costPrice stored on productVariant at
 * the time of sale (unitCostSnapshot is not on sale_items in the Phase 2
 * schema; we join via variant.costPrice as the best available proxy).
 * Labelled "estimate" in all responses until a confirmed costing method
 * (OD-005) is applied and a costPrice snapshot is added to sale_items.
 */
import { Injectable } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../prisma/prisma.service';
import { buildMeta } from '../../common/dto/pagination.dto';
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
    return {
      ...(from ? { gte: new Date(from) } : {}),
      ...(to ? { lte: new Date(to) } : {}),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 1. RETAIL SALES REPORT
  //    Formula: revenue = SUM(sale_items.lineTotal) for COMPLETED sales
  //    Filters: branchId, cashierId, categoryId, customerId, date range
  // ─────────────────────────────────────────────────────────────────────────

  async salesReport(filter: SalesReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      status: 'COMPLETED' as const,
      ...(filter.branchId ? { branchId: filter.branchId } : {}),
      ...(filter.cashierId ? { cashierId: filter.cashierId } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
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
      let revenueTotal = new Decimal(0);
      let costTotal = new Decimal(0);

      const enrichedItems = s.items.map((item) => {
        const lineRevenue = new Decimal(String(item.lineTotal));
        const lineCost = new Decimal(String(item.variant.costPrice)).times(
          String(item.quantity),
        );
        revenueTotal = revenueTotal.plus(lineRevenue);
        costTotal = costTotal.plus(lineCost);
        return {
          ...item,
          grossMarginEstimate: lineRevenue.minus(lineCost).toFixed(4),
        };
      });

      return {
        id: s.id,
        receiptNumber: s.receiptNumber,
        completedAt: s.completedAt,
        branch: s.branch,
        cashier: s.cashier,
        customer: s.customer,
        subtotal: String(s.subtotal),
        discountTotal: String(s.discountTotal),
        total: String(s.total),
        payments: s.payments,
        items: enrichedItems,
        grossMarginEstimate: revenueTotal.minus(costTotal).toFixed(4),
        grossMarginNote: 'Estimate using current costPrice — not finalized until OD-005 costing method is confirmed',
      };
    });

    // Aggregate summary
    const summary = {
      saleCount: enriched.length,
      totalRevenue: enriched
        .reduce((s, r) => s.plus(r.total), new Decimal(0))
        .toFixed(4),
      totalDiscount: enriched
        .reduce((s, r) => s.plus(r.discountTotal), new Decimal(0))
        .toFixed(4),
      grossMarginEstimate: enriched
        .reduce((s, r) => s.plus(r.grossMarginEstimate), new Decimal(0))
        .toFixed(4),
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

  async wholesaleReport(filter: WholesaleReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      status: { not: 'VOIDED' as const },
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(this.dateRange(filter.from, filter.to)
        ? { issuedAt: this.dateRange(filter.from, filter.to) }
        : {}),
      ...(filter.branchId
        ? { order: { branchId: filter.branchId } }
        : {}),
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
          payments: { select: { method: true, amount: true, paidAt: true } },
          order: {
            select: {
              orderRef: true,
              customer: { select: { id: true, name: true } },
              branch: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const summary = {
      invoiceCount: invoices.length,
      totalInvoiced: invoices
        .reduce((s, i) => s.plus(String(i.total)), new Decimal(0))
        .toFixed(4),
      totalPaid: invoices
        .reduce((s, i) => s.plus(String(i.paidAmount)), new Decimal(0))
        .toFixed(4),
      totalOutstanding: invoices
        .reduce(
          (s, i) =>
            s.plus(new Decimal(String(i.total)).minus(String(i.paidAmount))),
          new Decimal(0),
        )
        .toFixed(4),
    };

    return {
      summary,
      data: invoices,
      meta: buildMeta(total, page, limit),
      formula: {
        revenue: 'SUM(wholesale_invoice_items.lineTotal) where status ≠ VOIDED',
        outstanding: 'invoice.total − invoice.paidAmount per invoice',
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

  async repairReport(filter: RepairReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      ...(filter.branchId ? { branchId: filter.branchId } : {}),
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
      const partsConsumedCost = job.parts.reduce(
        (s, p) =>
          s.plus(
            new Decimal(String(p.unitCostSnapshot)).times(String(p.quantity)),
          ),
        new Decimal(0),
      );

      const invoiceTotal = job.invoices.reduce(
        (s, inv) => s.plus(String(inv.total)),
        new Decimal(0),
      );

      return {
        id: job.id,
        jobNumber: job.jobNumber,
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
        invoiceTotal: invoiceTotal.toFixed(4),
        invoices: job.invoices,
      };
    });

    const summary = {
      jobCount: enriched.length,
      totalRevenue: enriched
        .reduce((s, j) => s.plus(j.invoiceTotal), new Decimal(0))
        .toFixed(4),
      totalLabour: enriched
        .reduce((s, j) => s.plus(j.labourCharge), new Decimal(0))
        .toFixed(4),
      totalPartsCost: enriched
        .reduce((s, j) => s.plus(j.partsConsumedCost), new Decimal(0))
        .toFixed(4),
    };

    return {
      summary,
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        revenue: 'SUM(repair_invoices.total) where status ≠ VOIDED',
        partsCost: 'SUM(unitCostSnapshot × quantity) for CONSUMPTION movements',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 4. PURCHASE REPORT
  //    Formula: committed spend = SUM(purchase_order_items.agreedCost × orderedQty) per PO
  //    Filters: supplierId, branchId, status, date range
  // ─────────────────────────────────────────────────────────────────────────

  async purchaseReport(filter: PurchaseReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

    const where = {
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...(filter.branchId ? { branchId: filter.branchId } : {}),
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
            select: { receiptDate: true, items: { select: { acceptedQty: true, unitCost: true } } },
          },
        },
      }),
    ]);

    const enriched = pos.map((po) => {
      const committedSpend = po.items.reduce(
        (s, i) =>
          s.plus(
            new Decimal(String(i.agreedCost)).times(String(i.orderedQty)),
          ),
        new Decimal(0),
      );
      const receivedValue = po.receipts.reduce(
        (s, r) =>
          s.plus(
            r.items.reduce(
              (rs, ri) =>
                rs.plus(
                  new Decimal(String(ri.unitCost)).times(String(ri.acceptedQty)),
                ),
              new Decimal(0),
            ),
          ),
        new Decimal(0),
      );

      return {
        id: po.id,
        poNumber: po.poNumber,
        status: po.status,
        createdAt: po.createdAt,
        expectedDate: po.expectedDate,
        supplier: po.supplier,
        branch: po.branch,
        committedSpend: committedSpend.toFixed(4),
        receivedValue: receivedValue.toFixed(4),
        items: po.items,
      };
    });

    const summary = {
      poCount: enriched.length,
      totalCommitted: enriched
        .reduce((s, p) => s.plus(p.committedSpend), new Decimal(0))
        .toFixed(4),
      totalReceived: enriched
        .reduce((s, p) => s.plus(p.receivedValue), new Decimal(0))
        .toFixed(4),
    };

    return {
      summary,
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        committedSpend: 'SUM(agreedCost × orderedQty) per PO line',
        receivedValue: 'SUM(unitCost × acceptedQty) from purchase_receipts',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 5. INVENTORY VALUATION REPORT
  //    Formula: valuation = onHandQty × variant.costPrice per balance row
  //    Filters: warehouseId, categoryId, lowStockOnly
  // ─────────────────────────────────────────────────────────────────────────

  async inventoryValuationReport(filter: InventoryReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 100;

    const where = {
      ...(filter.warehouseId ? { warehouseId: filter.warehouseId } : {}),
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
      const available = onHand.minus(reserved).minus(repairResv);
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
        available: available.toFixed(4),
        costPrice: cost.toFixed(4),
        retailPrice: retail.toFixed(4),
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

    const summary = {
      skuCount: finalData.length,
      totalCostValuation: finalData
        .reduce((s, e) => s.plus(e.costValuation), new Decimal(0))
        .toFixed(4),
      totalRetailValuation: finalData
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
        available: 'onHandQty − reservedQty − repairResvQty',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 6. STOCK MOVEMENT REPORT
  //    All ledger entries, filterable by variant/warehouse/type/date
  // ─────────────────────────────────────────────────────────────────────────

  async stockMovementReport(filter: StockMovementReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 100;

    const where = {
      ...(filter.variantId ? { variantId: filter.variantId } : {}),
      ...(filter.warehouseId ? { warehouseId: filter.warehouseId } : {}),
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

  async customerReport(filter: CustomerReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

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
          _count: {
            select: { sales: true, salesOrders: true, repairJobs: true },
          },
        },
      }),
    ]);

    // For each customer, compute totals from their transactions
    const enriched = await Promise.all(
      customers.map(async (c) => {
        const [retailTotal, wholesaleOutstanding] = await Promise.all([
          // Retail: sum of completed sales
          this.prisma.sale.aggregate({
            where: { customerId: c.id, status: 'COMPLETED' },
            _sum: { total: true },
          }),
          // Wholesale: sum of outstanding invoice balances
          this.prisma.wholesaleInvoice.findMany({
            where: {
              customerId: c.id,
              status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
            },
            select: { total: true, paidAmount: true },
          }),
        ]);

        const outstanding = wholesaleOutstanding.reduce(
          (s, inv) =>
            s.plus(
              new Decimal(String(inv.total)).minus(String(inv.paidAmount)),
            ),
          new Decimal(0),
        );

        return {
          id: c.id,
          name: c.name,
          type: c.type,
          phone: c.phone,
          email: c.email,
          priceTier: c.priceTier,
          creditLimit: String(c.creditLimit),
          saleCount: c._count.sales,
          orderCount: c._count.salesOrders,
          repairCount: c._count.repairJobs,
          totalRetailRevenue: String(retailTotal._sum.total ?? '0'),
          wholesaleOutstanding: outstanding.toFixed(4),
        };
      }),
    );

    return {
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        retailRevenue: 'SUM(sales.total) where status = COMPLETED',
        wholesaleOutstanding: 'SUM(invoice.total − invoice.paidAmount) for open invoices',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 8. SUPPLIER REPORT
  //    Shows supplier activity: total POs, received value, outstanding payables
  // ─────────────────────────────────────────────────────────────────────────

  async supplierReport(filter: SupplierReportFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;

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

    const enriched = await Promise.all(
      suppliers.map(async (s) => {
        const payables = await this.prisma.supplierInvoice.findMany({
          where: { supplierId: s.id, status: { in: ['UNPAID', 'PARTIAL'] } },
          select: { amount: true, paidAmount: true },
        });

        const outstanding = payables.reduce(
          (sum, inv) =>
            sum.plus(
              new Decimal(String(inv.amount)).minus(String(inv.paidAmount)),
            ),
          new Decimal(0),
        );

        return {
          id: s.id,
          name: s.name,
          phone: s.phone,
          email: s.email,
          paymentTermDays: s.paymentTermDays,
          poCount: s._count.purchaseOrders,
          invoiceCount: s._count.supplierInvoices,
          outstandingPayables: outstanding.toFixed(4),
        };
      }),
    );

    return {
      data: enriched,
      meta: buildMeta(total, page, limit),
      formula: {
        outstandingPayables: 'SUM(supplierInvoice.amount − paidAmount) for UNPAID/PARTIAL invoices',
        filters: filter,
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 9. PROFITABILITY REPORT (ESTIMATE)
  //    Covers all three operations in a single date range.
  //    Revenue: retail + wholesale + repair invoices
  //    Cost: cost of goods (via costPrice × qty) + repair parts cost
  //    COGS uses current costPrice (best proxy until OD-005 costing method confirmed)
  // ─────────────────────────────────────────────────────────────────────────

  async profitabilityReport(from?: string, to?: string, branchId?: string) {
    const dateFilter = this.dateRange(from, to);

    const [
      retailSales,
      wholesaleInvoices,
      repairInvoices,
      repairParts,
    ] = await Promise.all([
      // Retail: revenue from completed sales
      this.prisma.sale.findMany({
        where: {
          status: 'COMPLETED',
          ...(dateFilter ? { completedAt: dateFilter } : {}),
          ...(branchId ? { branchId } : {}),
        },
        include: {
          items: { include: { variant: { select: { costPrice: true } } } },
        },
      }),

      // Wholesale: revenue from non-voided invoices
      this.prisma.wholesaleInvoice.findMany({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
          ...(branchId ? { order: { branchId } } : {}),
        },
        include: {
          items: true,
        },
      }),

      // Repair: revenue from non-voided invoices
      this.prisma.repairInvoice.findMany({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
          ...(branchId ? { repairJob: { branchId } } : {}),
        },
        select: { total: true, partsTotal: true, labourCharge: true },
      }),

      // Repair parts cost (from actual consumption movements)
      this.prisma.repairJobPart.findMany({
        where: {
          movementType: 'CONSUMPTION',
          ...(dateFilter ? { recordedAt: dateFilter } : {}),
        },
        select: { quantity: true, unitCostSnapshot: true },
      }),
    ]);

    // Retail calculations
    let retailRevenue = new Decimal(0);
    let retailCOGS = new Decimal(0);
    for (const sale of retailSales) {
      retailRevenue = retailRevenue.plus(String(sale.total));
      for (const item of sale.items) {
        retailCOGS = retailCOGS.plus(
          new Decimal(String(item.variant.costPrice)).times(String(item.quantity)),
        );
      }
    }

    // Wholesale calculations
    let wholesaleRevenue = new Decimal(0);
    for (const inv of wholesaleInvoices) {
      wholesaleRevenue = wholesaleRevenue.plus(String(inv.total));
    }

    // Repair calculations
    let repairRevenue = new Decimal(0);
    let repairLabour = new Decimal(0);
    let repairPartsCost = new Decimal(0);
    for (const inv of repairInvoices) {
      repairRevenue = repairRevenue.plus(String(inv.total));
      repairLabour = repairLabour.plus(String(inv.labourCharge));
    }
    for (const part of repairParts) {
      repairPartsCost = repairPartsCost.plus(
        new Decimal(String(part.unitCostSnapshot)).times(String(part.quantity)),
      );
    }

    const totalRevenue = retailRevenue.plus(wholesaleRevenue).plus(repairRevenue);
    const totalCOGS = retailCOGS.plus(repairPartsCost);
    const grossMargin = totalRevenue.minus(totalCOGS);
    const grossMarginPct = totalRevenue.gt(0)
      ? grossMargin.div(totalRevenue).times(100).toFixed(2)
      : '0.00';

    return {
      period: { from: from ?? 'all-time', to: to ?? 'all-time' },
      retail: {
        revenue: retailRevenue.toFixed(4),
        cogs: retailCOGS.toFixed(4),
        grossMargin: retailRevenue.minus(retailCOGS).toFixed(4),
        saleCount: retailSales.length,
      },
      wholesale: {
        revenue: wholesaleRevenue.toFixed(4),
        invoiceCount: wholesaleInvoices.length,
      },
      repair: {
        revenue: repairRevenue.toFixed(4),
        labour: repairLabour.toFixed(4),
        partsCost: repairPartsCost.toFixed(4),
        grossMargin: repairRevenue.minus(repairPartsCost).toFixed(4),
        invoiceCount: repairInvoices.length,
      },
      combined: {
        totalRevenue: totalRevenue.toFixed(4),
        totalCOGS: totalCOGS.toFixed(4),
        grossMargin: grossMargin.toFixed(4),
        grossMarginPct,
      },
      disclaimer: 'Gross margin is an estimate. Wholesale COGS not calculated — no cost snapshot on wholesale_invoice_items. Full profitability requires OD-005 costing method confirmation.',
      formula: {
        retailCOGS: 'SUM(variant.costPrice × quantity) from sale_items [current costPrice — not a historical snapshot]',
        repairCOGS: 'SUM(unitCostSnapshot × quantity) from repair_job_parts where movementType=CONSUMPTION',
        grossMargin: 'revenue − COGS',
      },
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 10. PAYMENT AND OUTSTANDING BALANCE REPORT
  //     Wholesale receivables + supplier payables combined view
  // ─────────────────────────────────────────────────────────────────────────

  async paymentBalancesReport(from?: string, to?: string) {
    const dateFilter = this.dateRange(from, to);

    const [receivables, payables] = await Promise.all([
      this.prisma.wholesaleInvoice.findMany({
        where: {
          status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
        },
        include: {
          order: { select: { customer: { select: { name: true } } } },
          payments: { select: { amount: true, paidAt: true, method: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
      this.prisma.supplierInvoice.findMany({
        where: {
          status: { in: ['UNPAID', 'PARTIAL'] },
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: {
          supplier: { select: { name: true } },
          payments: { select: { amount: true, paidAt: true, method: true } },
        },
        orderBy: { dueDate: 'asc' },
      }),
    ]);

    const totalReceivable = receivables.reduce(
      (s, inv) =>
        s.plus(new Decimal(String(inv.total)).minus(String(inv.paidAmount))),
      new Decimal(0),
    );

    const totalPayable = payables.reduce(
      (s, inv) =>
        s.plus(new Decimal(String(inv.amount)).minus(String(inv.paidAmount))),
      new Decimal(0),
    );

    return {
      receivables: {
        count: receivables.length,
        totalOutstanding: totalReceivable.toFixed(4),
        items: receivables.map((inv) => ({
          invoiceNumber: inv.invoiceNumber,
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
        totalOutstanding: totalPayable.toFixed(4),
        items: payables.map((inv) => ({
          invoiceRef: inv.invoiceRef,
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
      netPosition: totalReceivable.minus(totalPayable).toFixed(4),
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

  async dashboardSummary(branchId?: string, from?: string, to?: string) {
    const dateFilter = this.dateRange(from, to);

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
      this.prisma.sale.aggregate({
        where: {
          status: 'COMPLETED',
          ...(branchId ? { branchId } : {}),
          ...(dateFilter ? { completedAt: dateFilter } : {}),
        },
        _sum: { total: true },
        _count: { id: true },
      }),

      // Wholesale invoiced
      this.prisma.wholesaleInvoice.aggregate({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
        },
        _sum: { total: true },
        _count: { id: true },
      }),

      // Repair revenue
      this.prisma.repairInvoice.aggregate({
        where: {
          status: { not: 'VOIDED' },
          ...(dateFilter ? { issuedAt: dateFilter } : {}),
        },
        _sum: { total: true },
        _count: { id: true },
      }),

      // Open repair jobs (not closed/cancelled)
      this.prisma.repairJob.count({
        where: {
          status: { notIn: ['COLLECTED', 'CANCELLED'] },
          ...(branchId ? { branchId } : {}),
        },
      }),

      // Low-stock items
      this.prisma.$queryRaw<[{ count: bigint }]>`
        SELECT COUNT(*) AS count
        FROM stock_balances sb
        JOIN product_variants pv ON sb."variantId" = pv.id
        WHERE (sb."onHandQty" - sb."reservedQty" - sb."repairResvQty") <= pv."reorderPoint"
      `,

      // Overdue wholesale invoices
      this.prisma.wholesaleInvoice.aggregate({
        where: {
          status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
          dueDate: { lt: new Date() },
        },
        _sum: { total: true, paidAmount: true },
        _count: { id: true },
      }),

      // Active product variants
      this.prisma.productVariant.count({ where: { isActive: true } }),

      // Active customers
      this.prisma.customer.count({ where: { isActive: true, isWalkIn: false } }),
    ]);

    const overdueOutstanding = new Decimal(
      String(overdueInvoiceAgg._sum.total ?? '0'),
    ).minus(String(overdueInvoiceAgg._sum.paidAmount ?? '0'));

    const totalRevenue = new Decimal(
      String(retailSaleAgg._sum.total ?? '0'),
    )
      .plus(String(wholesaleInvoiceAgg._sum.total ?? '0'))
      .plus(String(repairInvoiceAgg._sum.total ?? '0'));

    return {
      period: { from: from ?? 'all-time', to: to ?? 'all-time' },
      kpis: {
        retailRevenue: String(retailSaleAgg._sum.total ?? '0'),
        retailSaleCount: retailSaleAgg._count.id,
        wholesaleRevenue: String(wholesaleInvoiceAgg._sum.total ?? '0'),
        wholesaleInvoiceCount: wholesaleInvoiceAgg._count.id,
        repairRevenue: String(repairInvoiceAgg._sum.total ?? '0'),
        repairInvoiceCount: repairInvoiceAgg._count.id,
        totalRevenue: totalRevenue.toFixed(4),
        openRepairJobs,
        lowStockItemCount: Number((lowStockCount as Array<{ count: bigint }>)[0]?.count ?? 0),
        overdueInvoiceCount: overdueInvoiceAgg._count.id,
        overdueOutstanding: overdueOutstanding.toFixed(4),
        activeProductVariants: activeProductCount,
        activeCustomers: activeCustomerCount,
      },
      dataSource: 'Live database aggregations — no cached or hardcoded values',
    };
  }
}
