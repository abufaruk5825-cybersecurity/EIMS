import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import {
  CreateAdjustmentDto,
  StartStockCountDto,
  SubmitCountItemsDto,
  StockMovementFilterDto,
} from './dto/inventory.dto';
import {
  CreateStockTransferDto,
  DispatchStockTransferDto,
  ReceiveStockTransferDto,
} from './dto/transfer.dto';

function parsePositiveInt(raw: string | undefined, fallback: number, max = 100): number {
  const n = raw ? parseInt(raw, 10) : fallback;
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags('inventory')
@ApiBearerAuth()
@Controller({ path: 'inventory', version: '1' })
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  // ── Balances and availability ─────────────────────────────────────────────

  @Get()
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock balances with available-to-sell and low-stock flag' })
  getStockBalances(
    @CurrentUser() actor: UserPayload,
    @Query('warehouseId') warehouseId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.getStockBalances(
      warehouseId,
      categoryId,
      parsePositiveInt(page, 1, 10_000),
      parsePositiveInt(limit, 50, 100),
      actor,
    );
  }

  @Get('variant/:variantId')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock balance for one variant in one warehouse' })
  getVariantBalance(
    @Param('variantId') variantId: string,
    @Query('warehouseId') warehouseId: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.getVariantBalance(variantId, warehouseId, actor);
  }

  @Get('low-stock')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Items at or below their reorder point' })
  getLowStockAlerts(
    @CurrentUser() actor: UserPayload,
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.getLowStockAlerts(
      warehouseId,
      parsePositiveInt(page, 1, 10_000),
      parsePositiveInt(limit, 50, 100),
      actor,
    );
  }

  // ── Movement ledger ───────────────────────────────────────────────────────

  @Get('movements')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock movement ledger (paginated, filterable)' })
  getMovements(@Query() filter: StockMovementFilterDto, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.getMovements(filter, actor);
  }

  // ── Adjustments ───────────────────────────────────────────────────────────

  @Post('adjustments')
  @RequirePermission('inventory:adjust')
  @ApiOperation({ summary: 'Create a manual stock adjustment (requires reason code)' })
  createAdjustment(
    @Body() dto: CreateAdjustmentDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.createAdjustment(dto, actor);
  }

  // ── Stock counts ──────────────────────────────────────────────────────────

  @Get('counts')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'List stock counts' })
  listStockCounts(
    @CurrentUser() actor: UserPayload,
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listStockCounts(
      warehouseId,
      parsePositiveInt(page, 1, 10_000),
      parsePositiveInt(limit, 20, 100),
      actor,
    );
  }

  @Post('counts')
  @RequirePermission('inventory:count')
  @ApiOperation({ summary: 'Start a new stock count for a warehouse' })
  startStockCount(
    @Body() dto: StartStockCountDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.startStockCount(dto, actor);
  }

  @Get('counts/:id')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock count detail with items' })
  getStockCount(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.getStockCount(id, actor);
  }

  @Patch('counts/:id/items')
  @RequirePermission('inventory:count')
  @ApiOperation({ summary: 'Record counted quantities for count items' })
  updateCountItems(
    @Param('id') id: string,
    @Body() dto: SubmitCountItemsDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.updateCountItems(id, dto, actor);
  }

  @Post('counts/:id/submit')
  @RequirePermission('inventory:count')
  @ApiOperation({ summary: 'Submit count for approval (calculates variances)' })
  submitCount(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.submitCount(id, actor);
  }

  @Post('counts/:id/approve')
  @RequirePermission('inventory:approve')
  @ApiOperation({ summary: 'Approve count — posts COUNT_ADJUSTMENT movements' })
  approveCount(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.approveCount(id, actor);
  }

  @Post('counts/:id/reject')
  @RequirePermission('inventory:approve')
  @ApiOperation({ summary: 'Reject count' })
  rejectCount(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.rejectCount(id, actor);
  }

  // ── Stock Transfers ───────────────────────────────────────────────────────

  @Get('transfers')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'List warehouse stock transfers' })
  listTransfers(
    @CurrentUser() actor: UserPayload,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listTransfers(
      warehouseId,
      status,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      actor,
    );
  }

  @Post('transfers')
  @RequirePermission('inventory:transfer')
  @ApiOperation({ summary: 'Create a draft warehouse stock transfer' })
  createTransfer(
    @Body() dto: CreateStockTransferDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.createTransfer(dto, actor);
  }

  @Get('transfers/:id')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock transfer detail with items' })
  getTransfer(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.getTransfer(id, actor);
  }

  @Post('transfers/:id/confirm')
  @RequirePermission('inventory:transfer')
  @ApiOperation({ summary: 'Confirm a draft stock transfer' })
  confirmTransfer(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.confirmTransfer(id, actor);
  }

  @Post('transfers/:id/dispatch')
  @RequirePermission('inventory:transfer')
  @ApiOperation({ summary: 'Dispatch transfer — moves stock from source ON_HAND to destination IN_TRANSIT' })
  dispatchTransfer(
    @Param('id') id: string,
    @Body() dto: DispatchStockTransferDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.dispatchTransfer(id, dto, actor);
  }

  @Post('transfers/:id/receive')
  @RequirePermission('inventory:transfer')
  @ApiOperation({ summary: 'Receive transfer — moves IN_TRANSIT to ON_HAND and routes shortage to QUARANTINE' })
  receiveTransfer(
    @Param('id') id: string,
    @Body() dto: ReceiveStockTransferDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.inventoryService.receiveTransfer(id, dto, actor);
  }

  @Post('transfers/:id/cancel')
  @RequirePermission('inventory:transfer')
  @ApiOperation({ summary: 'Cancel a draft or confirmed stock transfer' })
  cancelTransfer(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.inventoryService.cancelTransfer(id, actor);
  }
}
