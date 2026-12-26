import { Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { buildMeta } from '../../common/dto/pagination.dto';

function generateTempPassword(): string {
  // 16 URL-safe random characters + guaranteed mixed classes
  const core = randomBytes(12).toString('base64url');
  return `Eims!${core}`;
}

@Injectable()
export class AdminCustomerAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: {
    search?: string;
    isActive?: boolean;
    lockedOnly?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const search = query.search?.trim();

    const where = {
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(query.lockedOnly ? { lockedUntil: { gt: new Date() } } : {}),
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' as const } },
              { phone: { contains: search, mode: 'insensitive' as const } },
              { customer: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, accounts] = await this.prisma.$transaction([
      this.prisma.customerAccount.count({ where }),
      this.prisma.customerAccount.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          customerId: true,
          email: true,
          phone: true,
          isActive: true,
          isEmailVerified: true,
          failedLoginCount: true,
          lockedUntil: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          customer: { select: { id: true, name: true, phone: true, email: true } },
          _count: { select: { orders: true, addresses: true } },
        },
      }),
    ]);

    return { data: accounts, meta: buildMeta(total, page, limit) };
  }

  async detail(id: string) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        email: true,
        phone: true,
        isActive: true,
        isEmailVerified: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        customer: {
          select: { id: true, name: true, phone: true, email: true, type: true, priceTier: true },
        },
        addresses: {
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        },
        orders: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            total: true,
            currency: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            orders: true,
            addresses: true,
            refreshTokens: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
          },
        },
      },
    });
    if (!account) throw new NotFoundException('Customer account not found');
    return account;
  }

  async setActive(
    id: string,
    isActive: boolean,
    reason: string | undefined,
    actor: UserPayload,
  ) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: { id: true, email: true, isActive: true },
    });
    if (!account) throw new NotFoundException('Customer account not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.customerAccount.update({
        where: { id },
        data: { isActive },
      });
      if (!isActive) {
        await tx.customerRefreshToken.updateMany({
          where: { customerAccountId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: isActive ? 'CUSTOMER_ACCOUNT_ACTIVATED' : 'CUSTOMER_ACCOUNT_DEACTIVATED',
      entityType: 'customerAccount',
      entityId: id,
      beforeData: { isActive: account.isActive },
      afterData: { isActive, reason: reason?.trim() || undefined },
    });

    return this.detail(id);
  }

  async unlock(id: string, actor: UserPayload) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: { id: true, email: true, failedLoginCount: true, lockedUntil: true },
    });
    if (!account) throw new NotFoundException('Customer account not found');

    await this.prisma.customerAccount.update({
      where: { id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_ACCOUNT_UNLOCKED',
      entityType: 'customerAccount',
      entityId: id,
      beforeData: {
        failedLoginCount: account.failedLoginCount,
        lockedUntil: account.lockedUntil?.toISOString() ?? null,
      },
      afterData: { failedLoginCount: 0, lockedUntil: null },
    });

    return this.detail(id);
  }

  async revokeSessions(id: string, actor: UserPayload) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
    if (!account) throw new NotFoundException('Customer account not found');

    const result = await this.prisma.customerRefreshToken.updateMany({
      where: { customerAccountId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_SESSIONS_REVOKED',
      entityType: 'customerAccount',
      entityId: id,
      afterData: { revokedSessions: result.count },
    });

    return { accountId: id, revokedSessions: result.count };
  }

  async issueTemporaryPassword(
    id: string,
    note: string | undefined,
    actor: UserPayload,
  ) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
    if (!account) throw new NotFoundException('Customer account not found');

    const temporaryPassword = generateTempPassword();
    const passwordHash = await argon2.hash(temporaryPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.customerAccount.update({
        where: { id },
        data: {
          passwordHash,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await tx.customerRefreshToken.updateMany({
        where: { customerAccountId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    // Security: never log plaintext temporary passwords in audit logs
    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_PASSWORD_RESET_BY_ADMIN',
      entityType: 'customerAccount',
      entityId: id,
      afterData: { note: note?.trim() || undefined, sessionsRevoked: true },
    });

    return {
      accountId: id,
      email: account.email,
      temporaryPassword,
      notice:
        'Share this temporary password securely with the customer once. It is stored hashed and will not be shown again.',
    };
  }
}
