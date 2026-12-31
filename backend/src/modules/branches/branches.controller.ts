import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { BranchesService } from './branches.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import {
  CreateBranchDto,
  UpdateBranchDto,
  CreateWarehouseDto,
  UpdateWarehouseDto,
} from './dto/branch.dto';

@ApiTags('branches')
@ApiBearerAuth()
@Controller({ path: 'branches', version: '1' })
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @RequirePermission('branches:read')
  @ApiOperation({ summary: 'List branches with their warehouses (scoped by user branch access)' })
  findAllBranches(
    @CurrentUser() actor: UserPayload,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.branchesService.findAllBranches(includeInactive === 'true', actor);
  }

  @Get('warehouses')
  @RequirePermission('branches:read')
  @ApiOperation({ summary: 'List warehouses (optionally filtered by branch, scoped by user branch access)' })
  findAllWarehouses(
    @CurrentUser() actor: UserPayload,
    @Query('branchId') branchId?: string,
  ) {
    return this.branchesService.findAllWarehouses(branchId, actor);
  }

  @Post('warehouses')
  @RequirePermission('branches:create')
  @ApiOperation({ summary: 'Create a warehouse inside a branch' })
  createWarehouse(
    @Body() dto: CreateWarehouseDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.branchesService.createWarehouse(dto, actor);
  }

  @Patch('warehouses/:id')
  @RequirePermission('branches:edit')
  @ApiOperation({ summary: 'Update a warehouse' })
  updateWarehouse(
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.branchesService.updateWarehouse(id, dto, actor);
  }

  @Post('warehouses/:id/archive')
  @RequirePermission('branches:edit')
  @ApiOperation({ summary: 'Archive a warehouse' })
  archiveWarehouse(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.branchesService.archiveWarehouse(id, actor);
  }

  @Get(':id')
  @RequirePermission('branches:read')
  @ApiOperation({ summary: 'Branch detail with warehouses' })
  findOneBranch(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.branchesService.findOneBranch(id, actor);
  }

  @Post()
  @RequirePermission('branches:create')
  @ApiOperation({ summary: 'Create a branch' })
  createBranch(
    @Body() dto: CreateBranchDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.branchesService.createBranch(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('branches:edit')
  @ApiOperation({ summary: 'Update a branch' })
  updateBranch(
    @Param('id') id: string,
    @Body() dto: UpdateBranchDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.branchesService.updateBranch(id, dto, actor);
  }
}
