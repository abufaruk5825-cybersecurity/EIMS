import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
} from '@nestjs/swagger';
import { UsersService } from './users.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  CreateUserDto,
  UpdateUserDto,
  AssignRolesDto,
} from './dto/create-user.dto';

// Prisma cuid ids are not UUIDs — validate as a plain id string instead
const IdPipe = {
  transform: (value: string) => {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(value ?? '')) {
      throw new BadRequestException('Invalid user id');
    }
    return value;
  },
} as const;

@ApiTags('users')
@ApiBearerAuth()
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermission('users:read')
  @ApiOperation({ summary: 'List users (paginated, searchable)' })
  findAll(
    @Query() pagination: PaginationDto,
    @Query('search') search?: string,
  ) {
    return this.usersService.findAll(pagination, search);
  }

  @Get(':id')
  @RequirePermission('users:read')
  @ApiOperation({ summary: 'User detail with roles' })
  findOne(@Param('id', IdPipe) id: string) {
    return this.usersService.findOne(id);
  }

  @Post()
  @RequirePermission('users:create')
  @ApiOperation({ summary: 'Create a user and assign roles' })
  create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.usersService.create(dto, actor);
  }

  @Patch(':id')
  @RequirePermission('users:edit')
  @ApiOperation({ summary: 'Update user profile fields' })
  update(
    @Param('id', IdPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.usersService.update(id, dto, actor);
  }

  @Post(':id/deactivate')
  @RequirePermission('users:edit')
  @ApiOperation({ summary: 'Deactivate a user and revoke sessions' })
  deactivate(
    @Param('id', IdPipe) id: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.usersService.deactivate(id, actor);
  }

  @Post(':id/activate')
  @RequirePermission('users:edit')
  @ApiOperation({ summary: 'Reactivate a user' })
  activate(
    @Param('id', IdPipe) id: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.usersService.activate(id, actor);
  }

  @Post(':id/roles')
  @RequirePermission('users:assign-roles')
  @ApiOperation({ summary: 'Replace a user role assignments' })
  assignRoles(
    @Param('id', IdPipe) id: string,
    @Body() dto: AssignRolesDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.usersService.assignRoles(id, dto.roleNames, actor);
  }
}
