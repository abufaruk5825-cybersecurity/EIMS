import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { SalesListQueryDto } from '../../common/dto/list-query.dto';
import { CreateSaleDto, VoidSaleDto, CreateReturnDto } from './dto/sale.dto';

function parsePositiveInt(raw: string | undefined, fallback: number, max = 100): number {
  const n = raw ? parseInt(raw, 10) : fallback;
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags('sales')
@ApiBearerAuth()
@Controller({ path: 'sales', version: '1' })
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get('returns')
  @RequirePermission('sales:read')
  @ApiOperation({ summary: 'List retail returns' })
  findAllReturns(
    @CurrentUser() actor: UserPayload,
    @Query('saleId') saleId?: string,
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.salesService.findAllReturns(
      saleId,
      branchId,
      parsePositiveInt(page, 1, 10_000),
      parsePositiveInt(limit, 20, 100),
      actor,
    );
  }

  @Post('returns')
  @RequirePermission('sales:return')
  @ApiOperation({ summary: 'Process a retail return and refund' })
  createReturn(
    @Body() dto: CreateReturnDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.salesService.createReturn(dto, actor);
  }

  @Get()
  @RequirePermission('sales:read')
  @ApiOperation({ summary: 'List retail sales (paginated, filterable)' })
  findAll(@Query() query: SalesListQueryDto, @CurrentUser() actor: UserPayload) {
    return this.salesService.findAll(query, query.branchId, query.customerId, query.from, query.to, actor);
  }

  @Post()
  @RequirePermission('sales:create')
  @ApiOperation({
    summary: 'Complete a retail sale — atomically commits stock, payment and receipt',
  })
  create(@Body() dto: CreateSaleDto, @CurrentUser() actor: UserPayload) {
    return this.salesService.create(dto, actor);
  }

  @Get(':id')
  @RequirePermission('sales:read')
  @ApiOperation({ summary: 'Sale detail with line items and payments' })
  findOne(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.salesService.findOne(id, actor);
  }

  @Post(':id/void')
  @RequirePermission('sales:void')
  @ApiOperation({ summary: 'Void a completed sale — reverses stock movements' })
  void(
    @Param('id') id: string,
    @Body() dto: VoidSaleDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.salesService.void(id, dto, actor);
  }
}
