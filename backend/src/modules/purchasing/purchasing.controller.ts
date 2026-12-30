import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { PurchasingService } from './purchasing.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PurchaseOrderListQueryDto, SupplierDocListQueryDto } from '../../common/dto/list-query.dto';
import {
  CreatePurchaseOrderDto,
  CreateSupplierInvoiceDto,
  CreateSupplierReturnDto,
  ReceivePurchaseOrderDto,
  RecordSupplierPaymentDto,
} from './dto/purchasing.dto';

@ApiTags('purchasing')
@ApiBearerAuth()
@Controller({ path: 'purchasing', version: '1' })
export class PurchasingController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'List purchase orders (paginated, filterable)' })
  findAll(@Query() query: PurchaseOrderListQueryDto, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.findAll(query, query.supplierId, query.branchId, query.status, actor);
  }

  // ── Supplier Invoices & Payments (static routes declared before :id) ─────

  @Get('invoices')
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'List supplier invoices with outstanding balances' })
  listInvoices(@Query() query: SupplierDocListQueryDto, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.listInvoices(query, query.supplierId, query.status, actor);
  }

  @Post('invoices')
  @RequirePermission('purchasing:invoice')
  @ApiOperation({ summary: 'Create a supplier invoice (inherits PO currency when linked)' })
  createInvoice(
    @Body() dto: CreateSupplierInvoiceDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.purchasingService.createInvoice(dto, actor);
  }

  @Get('invoices/:id')
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'Get supplier invoice detail and payment history' })
  getInvoice(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.getInvoice(id, actor);
  }

  @Post('invoices/:id/payments')
  @RequirePermission('purchasing:pay')
  @ApiOperation({ summary: 'Record a payment against a supplier invoice' })
  recordInvoicePayment(
    @Param('id') id: string,
    @Body() dto: RecordSupplierPaymentDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.purchasingService.recordInvoicePayment(id, dto, actor);
  }

  // ── Supplier Returns (static routes declared before :id) ──────────────────

  @Get('returns')
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'List supplier returns' })
  listReturns(@Query() query: SupplierDocListQueryDto, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.listReturns(query, query.supplierId, query.status, actor);
  }

  @Post('returns')
  @RequirePermission('purchasing:return')
  @ApiOperation({ summary: 'Create a pending supplier return' })
  createReturn(
    @Body() dto: CreateSupplierReturnDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.purchasingService.createReturn(dto, actor);
  }

  @Get('returns/:id')
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'Get supplier return detail' })
  getReturn(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.getReturn(id, actor);
  }

  @Post('returns/:id/approve')
  @RequirePermission('purchasing:return')
  @ApiOperation({ summary: 'Approve supplier return — posts SUPPLIER_RETURN stock movements' })
  approveReturn(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.approveReturn(id, actor);
  }

  @Post('returns/:id/cancel')
  @RequirePermission('purchasing:return')
  @ApiOperation({ summary: 'Cancel a pending supplier return' })
  cancelReturn(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.cancelReturn(id, actor);
  }

  @Get(':id')
  @RequirePermission('purchasing:read')
  @ApiOperation({ summary: 'Purchase order detail with items and receipts' })
  findOne(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.findOne(id, actor);
  }

  @Post()
  @RequirePermission('purchasing:create')
  @ApiOperation({ summary: 'Create a draft purchase order' })
  create(
    @Body() dto: CreatePurchaseOrderDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.purchasingService.create(dto, actor);
  }

  @Post(':id/submit')
  @RequirePermission('purchasing:create')
  @ApiOperation({ summary: 'Submit a draft purchase order for approval' })
  submit(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.submit(id, actor);
  }

  @Post(':id/approve')
  @RequirePermission('purchasing:approve')
  @ApiOperation({ summary: 'Approve a purchase order' })
  approve(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.approve(id, actor);
  }

  @Post(':id/receive')
  @RequirePermission('purchasing:receive')
  @ApiOperation({ summary: 'Receive goods against an approved PO — posts PURCHASE_RECEIPT movements' })
  receive(
    @Param('id') id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.purchasingService.receive(id, dto, actor);
  }

  @Post(':id/cancel')
  @RequirePermission('purchasing:approve')
  @ApiOperation({ summary: 'Cancel an unreceived purchase order' })
  cancel(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.purchasingService.cancel(id, actor);
  }
}
