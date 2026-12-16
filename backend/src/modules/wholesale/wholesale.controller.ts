import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { WholesaleService } from './wholesale.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  CreateQuotationDto,
  ConvertQuotationDto,
  FulfillOrderDto,
  RecordWholesalePaymentDto,
  IssueCreditNoteDto,
} from './dto/wholesale.dto';

@ApiTags('wholesale')
@ApiBearerAuth()
@Controller({ path: 'wholesale', version: '1' })
export class WholesaleController {
  constructor(private readonly wholesaleService: WholesaleService) {}

  // ── Quotations ─────────────────────────────────────────────────────────────

  @Get('quotations')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'List quotations' })
  findAllQuotations(
    @Query() pagination: PaginationDto,
    @Query('customerId') customerId?: string,
    @Query('status') status?: string,
  ) {
    return this.wholesaleService.findAllQuotations(pagination, customerId, status);
  }

  @Post('quotations')
  @RequirePermission('wholesale:create')
  @ApiOperation({ summary: 'Create a quotation with wholesale pricing' })
  createQuotation(@Body() dto: CreateQuotationDto, @CurrentUser() actor: UserPayload) {
    return this.wholesaleService.createQuotation(dto, actor);
  }

  @Get('quotations/:id')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'Quotation detail with items' })
  findOneQuotation(@Param('id') id: string) {
    return this.wholesaleService.findOneQuotation(id);
  }

  @Post('quotations/:id/send')
  @RequirePermission('wholesale:edit')
  @ApiOperation({ summary: 'Mark quotation as sent to customer' })
  sendQuotation(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.wholesaleService.sendQuotation(id, actor);
  }

  @Post('quotations/:id/decline')
  @RequirePermission('wholesale:edit')
  @ApiOperation({ summary: 'Mark quotation as declined by customer' })
  declineQuotation(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.wholesaleService.declineQuotation(id, actor);
  }

  @Post('quotations/:id/convert')
  @RequirePermission('wholesale:create')
  @ApiOperation({ summary: 'Convert quotation to confirmed sales order and reserve stock' })
  convertToOrder(
    @Param('id') id: string,
    @Body() dto: ConvertQuotationDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.wholesaleService.convertToOrder(id, dto, actor);
  }

  // ── Sales Orders ──────────────────────────────────────────────────────────

  @Get('orders')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'List sales orders' })
  findAllOrders(
    @Query() pagination: PaginationDto,
    @Query('customerId') customerId?: string,
    @Query('status') status?: string,
  ) {
    return this.wholesaleService.findAllOrders(pagination, customerId, status);
  }

  @Get('orders/:id')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'Sales order detail with items and invoices' })
  findOneOrder(@Param('id') id: string) {
    return this.wholesaleService.findOneOrder(id);
  }

  @Post('orders/:id/cancel')
  @RequirePermission('wholesale:edit')
  @ApiOperation({ summary: 'Cancel a sales order and release reserved stock' })
  cancelOrder(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.wholesaleService.cancelOrder(id, actor);
  }

  @Post('orders/:id/fulfill')
  @RequirePermission('wholesale:invoice')
  @ApiOperation({ summary: 'Fulfill order (full or partial) — creates wholesale invoice' })
  fulfillOrder(
    @Param('id') id: string,
    @Body() dto: FulfillOrderDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.wholesaleService.fulfillOrder(id, dto, actor);
  }

  // ── Invoices ──────────────────────────────────────────────────────────────

  @Get('invoices')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'List wholesale invoices' })
  findAllInvoices(
    @Query() pagination: PaginationDto,
    @Query('customerId') customerId?: string,
    @Query('status') status?: string,
  ) {
    return this.wholesaleService.findAllInvoices(pagination, customerId, status);
  }

  @Get('invoices/:id')
  @RequirePermission('wholesale:read')
  @ApiOperation({ summary: 'Invoice detail with payments and credit notes' })
  findOneInvoice(@Param('id') id: string) {
    return this.wholesaleService.findOneInvoice(id);
  }

  @Post('invoices/:id/payments')
  @RequirePermission('wholesale:pay')
  @ApiOperation({ summary: 'Record a payment against an invoice' })
  recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordWholesalePaymentDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.wholesaleService.recordPayment(id, dto, actor);
  }

  @Post('invoices/:id/credit-notes')
  @RequirePermission('wholesale:credit')
  @ApiOperation({ summary: 'Issue a credit note against an invoice' })
  issueCreditNote(
    @Param('id') id: string,
    @Body() dto: IssueCreditNoteDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.wholesaleService.issueCreditNote(id, dto, actor);
  }

  // ── Receivables ───────────────────────────────────────────────────────────

  @Get('receivables')
  @RequirePermission('reports:finance')
  @ApiOperation({ summary: 'Outstanding wholesale receivables' })
  getReceivables(
    @Query() pagination: PaginationDto,
    @Query('customerId') customerId?: string,
  ) {
    return this.wholesaleService.getReceivables(pagination, customerId);
  }
}
