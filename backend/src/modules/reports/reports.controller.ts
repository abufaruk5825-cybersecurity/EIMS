import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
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

@ApiTags('reports')
@ApiBearerAuth()
@Controller({ path: 'reports', version: '1' })
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  // ── Dashboard ─────────────────────────────────────────────────────────────

  @Get('dashboard')
  @RequirePermission('reports:read')
  @ApiOperation({ summary: 'Dashboard KPI summary — live data, scoped by branch and user permissions' })
  dashboard(
    @CurrentUser() actor: UserPayload,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.dashboardSummary(branchId, from, to, actor);
  }

  // ── Retail ────────────────────────────────────────────────────────────────

  @Get('sales')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Retail sales report with gross margin estimate',
    description: 'Revenue = SUM(lineTotal) for COMPLETED sales. Margin uses current costPrice.',
  })
  salesReport(
    @Query() filter: SalesReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.salesReport(filter, actor);
  }

  // ── Wholesale ─────────────────────────────────────────────────────────────

  @Get('wholesale')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Wholesale invoice report with outstanding receivables',
    description: 'Revenue = SUM(lineTotal) for non-VOIDED invoices.',
  })
  wholesaleReport(
    @Query() filter: WholesaleReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.wholesaleReport(filter, actor);
  }

  // ── Repair ────────────────────────────────────────────────────────────────

  @Get('repair')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Repair revenue and parts cost report',
    description: 'Revenue = repair invoices. Parts cost = unitCostSnapshot × qty for CONSUMPTION movements.',
  })
  repairReport(
    @Query() filter: RepairReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.repairReport(filter, actor);
  }

  // ── Purchasing ────────────────────────────────────────────────────────────

  @Get('purchases')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Purchase orders with committed and received spend',
    description: 'Committed = agreedCost × orderedQty. Received = unitCost × acceptedQty from receipts.',
  })
  purchaseReport(
    @Query() filter: PurchaseReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.purchaseReport(filter, actor);
  }

  // ── Inventory ─────────────────────────────────────────────────────────────

  @Get('inventory')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Inventory valuation report',
    description: 'Cost valuation = onHandQty × costPrice. Retail valuation = onHandQty × retailPrice.',
  })
  inventoryValuationReport(
    @Query() filter: InventoryReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.inventoryValuationReport(filter, actor);
  }

  @Get('stock-movements')
  @RequirePermission('reports:read')
  @ApiOperation({
    summary: 'Full stock movement ledger',
    description: 'Every stock change since system start. Append-only — no entry is ever deleted.',
  })
  stockMovementReport(
    @Query() filter: StockMovementReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.stockMovementReport(filter, actor);
  }

  // ── Customers / Suppliers ─────────────────────────────────────────────────

  @Get('customers')
  @RequirePermission('reports:read')
  @ApiOperation({ summary: 'Customer activity — retail revenue, wholesale outstanding' })
  customerReport(
    @Query() filter: CustomerReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.customerReport(filter, actor);
  }

  @Get('suppliers')
  @RequirePermission('reports:read')
  @ApiOperation({ summary: 'Supplier activity — PO counts and outstanding payables' })
  supplierReport(
    @Query() filter: SupplierReportFilterDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.reportsService.supplierReport(filter, actor);
  }

  // ── Profitability ─────────────────────────────────────────────────────────

  @Get('profitability')
  @RequirePermission('reports:finance')
  @ApiOperation({
    summary: 'Cross-operation gross margin estimate',
    description: 'Retail + wholesale + repair revenue vs COGS. ESTIMATE — costing method OD-005 pending.',
  })
  profitabilityReport(
    @CurrentUser() actor: UserPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.profitabilityReport(from, to, branchId, actor);
  }

  // ── Payments and Balances ─────────────────────────────────────────────────

  @Get('balances')
  @RequirePermission('reports:finance')
  @ApiOperation({
    summary: 'Wholesale receivables and supplier payables combined',
    description: 'Net position = total receivables − total payables.',
  })
  paymentBalancesReport(
    @CurrentUser() actor: UserPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.paymentBalancesReport(from, to, branchId, actor);
  }

  // ── Audit ─────────────────────────────────────────────────────────────────

  @Get('audit')
  @RequirePermission('reports:audit')
  @ApiOperation({
    summary: 'Audit log — immutable record of all system actions',
    description: 'Reads from audit_logs table. No entry can be modified or deleted.',
  })
  auditReport(@Query() filter: AuditReportFilterDto) {
    return this.reportsService.auditReport(filter);
  }
}
