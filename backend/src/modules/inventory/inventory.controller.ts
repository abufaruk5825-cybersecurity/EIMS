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
    @Query('warehouseId') warehouseId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.getStockBalances(
      warehouseId,
      categoryId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 50,
    );
  }

  @Get('variant/:variantId')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock balance for one variant in one warehouse' })
  getVariantBalance(
    @Param('variantId') variantId: string,
    @Query('warehouseId') warehouseId: string,
  ) {
    return this.inventoryService.getVariantBalance(variantId, warehouseId);
  }

  @Get('low-stock')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Items at or below their reorder point' })
  getLowStockAlerts(
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.getLowStockAlerts(
      warehouseId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 50,
    );
  }

  // ── Movement ledger ───────────────────────────────────────────────────────

  @Get('movements')
  @RequirePermission('inventory:read')
  @ApiOperation({ summary: 'Stock movement ledger (paginated, filterable)' })
  getMovements(@Query() filter: StockMovementFilterDto) {
    return this.inventoryService.getMovements(filter);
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
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventoryService.listStockCounts(
      warehouseId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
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
  getStockCount(@Param('id') id: string) {
    return this.inventoryService.getStockCount(id);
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
}
