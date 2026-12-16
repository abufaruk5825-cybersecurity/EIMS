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
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateSaleDto, VoidSaleDto, CreateReturnDto } from './dto/sale.dto';

@ApiTags('sales')
@ApiBearerAuth()
@Controller({ path: 'sales', version: '1' })
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get('returns')
  @RequirePermission('sales:read')
  @ApiOperation({ summary: 'List retail returns' })
  findAllReturns(
    @Query('saleId') saleId?: string,
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.salesService.findAllReturns(
      saleId,
      branchId,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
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
  findAll(
    @Query() pagination: PaginationDto,
    @Query('branchId') branchId?: string,
    @Query('customerId') customerId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.findAll(pagination, branchId, customerId, from, to);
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
  findOne(@Param('id') id: string) {
    return this.salesService.findOne(id);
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
