import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { CustomersService } from './customers.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  UpdateCreditDto,
} from './dto/customer.dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller({ path: 'customers', version: '1' })
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermission('customers:read')
  @ApiOperation({ summary: 'List customers' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('search') search?: string,
    @Query('type') type?: string,
  ) {
    return this.customersService.findAll(pagination, search, type);
  }

  @Get(':id')
  @RequirePermission('customers:read')
  @ApiOperation({ summary: 'Customer detail with transaction counts' })
  findOne(@Param('id') id: string) {
    return this.customersService.findOne(id);
  }

  @Post()
  @RequirePermission('customers:create')
  @ApiOperation({ summary: 'Create a customer' })
  create(@Body() dto: CreateCustomerDto, @CurrentUser() actor: UserPayload) {
    return this.customersService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('customers:edit')
  @ApiOperation({ summary: 'Update a customer' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.customersService.update(id, dto, actor);
  }

  @Post(':id/archive')
  @RequirePermission('customers:edit')
  @ApiOperation({ summary: 'Archive a customer' })
  archive(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.customersService.archive(id, actor);
  }

  @Patch(':id/credit')
  @RequirePermission('customers:credit')
  @ApiOperation({ summary: 'Update customer credit limit and payment terms' })
  updateCredit(
    @Param('id') id: string,
    @Body() dto: UpdateCreditDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.customersService.updateCredit(id, dto, actor);
  }
}
