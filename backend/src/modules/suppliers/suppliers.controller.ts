import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SuppliersService } from './suppliers.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';

@ApiTags('suppliers')
@ApiBearerAuth()
@Controller({ path: 'suppliers', version: '1' })
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermission('suppliers:read')
  @ApiOperation({ summary: 'List suppliers' })
  findAll(@Query() pagination: PaginationDto, @Query('search') search?: string) {
    return this.suppliersService.findAll(pagination, search);
  }

  @Get(':id')
  @RequirePermission('suppliers:read')
  @ApiOperation({ summary: 'Supplier detail' })
  findOne(@Param('id') id: string) {
    return this.suppliersService.findOne(id);
  }

  @Post()
  @RequirePermission('suppliers:create')
  @ApiOperation({ summary: 'Create a supplier' })
  create(@Body() dto: CreateSupplierDto, @CurrentUser() actor: UserPayload) {
    return this.suppliersService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('suppliers:edit')
  @ApiOperation({ summary: 'Update a supplier' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.suppliersService.update(id, dto, actor);
  }

  @Post(':id/archive')
  @RequirePermission('suppliers:edit')
  @ApiOperation({ summary: 'Archive a supplier' })
  archive(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.suppliersService.archive(id, actor);
  }
}
