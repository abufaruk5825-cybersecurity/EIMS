import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { RolesService } from './roles.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';

@ApiTags('roles')
@ApiBearerAuth()
@Controller({ path: 'roles', version: '1' })
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermission('roles:read')
  @ApiOperation({ summary: 'List all roles with their permissions' })
  findAll() {
    return this.rolesService.findAll();
  }

  @Get('permissions')
  @RequirePermission('roles:read')
  @ApiOperation({ summary: 'Catalog of all valid permission strings' })
  permissionsCatalog() {
    return this.rolesService.permissionsCatalog();
  }

  @Get(':id')
  @RequirePermission('roles:read')
  @ApiOperation({ summary: 'Role detail with permissions' })
  findOne(@Param('id') id: string) {
    return this.rolesService.findOne(id);
  }

  @Post()
  @RequirePermission('roles:create')
  @ApiOperation({ summary: 'Create a custom role' })
  create(@Body() dto: CreateRoleDto, @CurrentUser() actor: UserPayload) {
    return this.rolesService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('roles:edit')
  @ApiOperation({ summary: 'Update a role description and permissions' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.rolesService.update(id, dto, actor);
  }

  @Delete(':id')
  @RequirePermission('roles:delete')
  @ApiOperation({ summary: 'Delete a non-system, unassigned role' })
  remove(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.rolesService.remove(id, actor);
  }
}
