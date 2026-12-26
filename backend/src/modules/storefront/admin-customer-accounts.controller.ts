import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { AdminCustomerAccountsService } from './admin-customer-accounts.service';
import {
  ResetCustomerAccountPasswordDto,
  UpdateCustomerAccountStatusDto,
} from './dto/admin-customer-account.dto';

/**
 * Staff-only admin controller for managing online storefront CustomerAccount records.
 * Strictly guarded by global staff JwtAuthGuard + RbacGuard (NEVER marked @Public()).
 */
@ApiTags('online-customers-admin')
@ApiBearerAuth()
@Controller({ path: 'online-customers', version: '1' })
export class AdminCustomerAccountsController {
  constructor(private readonly accountsService: AdminCustomerAccountsService) {}

  @Get()
  @RequirePermission('online-orders:read')
  @ApiOperation({ summary: 'List and search online customer login accounts' })
  list(
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
    @Query('lockedOnly') lockedOnly?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.accountsService.list({
      search,
      isActive: isActive === 'true' ? true : isActive === 'false' ? false : undefined,
      lockedOnly: lockedOnly === 'true',
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermission('online-orders:read')
  @ApiOperation({ summary: 'Get online customer account details (no password hash)' })
  detail(@Param('id') id: string) {
    return this.accountsService.detail(id);
  }

  @Patch(':id/status')
  @RequirePermission('online-orders:manage')
  @ApiOperation({ summary: 'Activate or deactivate an online customer account' })
  setStatus(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerAccountStatusDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.accountsService.setActive(id, dto.isActive, dto.reason, actor);
  }

  @Post(':id/unlock')
  @RequirePermission('online-orders:manage')
  @ApiOperation({ summary: 'Clear failed login attempts and unlock a customer account' })
  unlock(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.accountsService.unlock(id, actor);
  }

  @Post(':id/revoke-sessions')
  @RequirePermission('online-orders:manage')
  @ApiOperation({ summary: 'Revoke all active refresh sessions for a customer account' })
  revokeSessions(@Param('id') id: string, @CurrentUser() actor: UserPayload) {
    return this.accountsService.revokeSessions(id, actor);
  }

  @Post(':id/reset-password')
  @RequirePermission('online-orders:manage')
  @ApiOperation({ summary: 'Issue a one-time CSPRNG temporary password and revoke sessions' })
  resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetCustomerAccountPasswordDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.accountsService.issueTemporaryPassword(id, dto.note, actor);
  }
}
