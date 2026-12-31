import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { RepairService } from './repair.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { RepairListQueryDto } from '../../common/dto/list-query.dto';
import {
  CreateRepairJobDto,
  UpdateRepairJobDto,
  RecordDiagnosisDto,
  AssignTechnicianDto,
  CustomerApprovalDto,
  ReservePartsDto,
  ConsumePartsDto,
  UpdateJobStatusDto,
  CreateRepairInvoiceDto,
  RecordRepairPaymentDto,
  CloseJobDto,
} from './dto/repair.dto';

@ApiTags('repair')
@ApiBearerAuth()
@Controller({ path: 'repair', version: '1' })
export class RepairController {
  constructor(private readonly repairService: RepairService) {}

  // ── Job cards ─────────────────────────────────────────────────────────────

  @Get()
  @RequirePermission('repair:read')
  @ApiOperation({ summary: 'List repair jobs (paginated, filterable)' })
  findAll(@Query() query: RepairListQueryDto, @CurrentUser() actor: UserPayload) {
    return this.repairService.findAll(query, query.branchId, query.technicianId, query.status, query.customerId, actor);
  }

  @Post()
  @RequirePermission('repair:create')
  @ApiOperation({ summary: 'Create a repair job card (device intake)' })
  create(@Body() dto: CreateRepairJobDto, @CurrentUser() actor: UserPayload) {
    return this.repairService.create(dto, actor);
  }

  @Get(':id')
  @RequirePermission('repair:read')
  @ApiOperation({ summary: 'Repair job detail with parts and invoices' })
  findOne(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.repairService.findOne(id, actor);
  }

  @Patch(':id')
  @RequirePermission('repair:edit')
  @ApiOperation({ summary: 'Update device details on the job card' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRepairJobDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.update(id, dto, actor);
  }

  @Post(':id/assign-technician')
  @RequirePermission('repair:edit')
  @ApiOperation({ summary: 'Assign a technician to the job' })
  assignTechnician(
    @Param('id') id: string,
    @Body() dto: AssignTechnicianDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.assignTechnician(id, dto, actor);
  }

  @Post(':id/diagnosis')
  @RequirePermission('repair:diagnose')
  @ApiOperation({ summary: 'Record diagnosis, notes, and labour charge' })
  recordDiagnosis(
    @Param('id') id: string,
    @Body() dto: RecordDiagnosisDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.recordDiagnosis(id, dto, actor);
  }

  @Post(':id/customer-approval')
  @RequirePermission('repair:edit')
  @ApiOperation({ summary: 'Record customer approval or decline of the estimate' })
  recordCustomerApproval(
    @Param('id') id: string,
    @Body() dto: CustomerApprovalDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.recordCustomerApproval(id, dto, actor);
  }

  @Post(':id/parts/reserve')
  @RequirePermission('repair:parts')
  @ApiOperation({ summary: 'Reserve spare parts from shared inventory for this job' })
  reserveParts(
    @Param('id') id: string,
    @Body() dto: ReservePartsDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.reserveParts(id, dto, actor);
  }

  @Post(':id/parts/consume')
  @RequirePermission('repair:parts')
  @ApiOperation({ summary: 'Record parts consumed during repair — deducts from shared inventory' })
  consumeParts(
    @Param('id') id: string,
    @Body() dto: ConsumePartsDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.consumeParts(id, dto, actor);
  }

  @Post(':id/status')
  @RequirePermission('repair:status')
  @ApiOperation({ summary: 'Update job status (enforces valid transitions)' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateJobStatusDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.updateStatus(id, dto, actor);
  }

  @Get(':id/warranty')
  @RequirePermission('repair:read')
  @ApiOperation({ summary: 'Check warranty status for a completed job' })
  checkWarranty(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.repairService.checkWarranty(id, actor);
  }

  // ── Invoices ──────────────────────────────────────────────────────────────

  @Get(':id/invoices')
  @RequirePermission('repair:read')
  @ApiOperation({ summary: 'List invoices for a repair job' })
  findJobInvoices(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.repairService.findJobInvoices(id, actor);
  }

  @Post(':id/invoices')
  @RequirePermission('repair:invoice')
  @ApiOperation({ summary: 'Generate repair invoice (parts + labour + tax)' })
  createInvoice(
    @Param('id') id: string,
    @Body() dto: CreateRepairInvoiceDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.createInvoice(id, dto, actor);
  }

  @Post(':id/invoices/:invoiceId/payments')
  @RequirePermission('repair:pay')
  @ApiOperation({ summary: 'Record a payment against a repair invoice' })
  recordPayment(
    @Param('id') jobId: string,
    @Param('invoiceId') invoiceId: string,
    @Body() dto: RecordRepairPaymentDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.recordPayment(jobId, invoiceId, dto, actor);
  }

  @Post(':id/close')
  @RequirePermission('repair:close')
  @ApiOperation({ summary: 'Close job on device collection (requires all invoices paid)' })
  closeJob(
    @Param('id') id: string,
    @Body() dto: CloseJobDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.repairService.closeJob(id, dto, actor);
  }
}
