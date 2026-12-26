import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import * as argon2 from 'argon2';
import { randomBytes, createHash } from 'crypto';

// Global-scope roles — users with these roles can see all branches
const GLOBAL_SCOPE_ROLES = new Set([
  'ADMIN',
  'BUSINESS_OWNER',
  'ACCOUNTANT',
  'AUDITOR',
  'PURCHASING_OFFICER',
]);

interface UserWithAuth {
  id: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  mustChangePassword?: boolean;
  failedLoginCount: number;
  lockedUntil: Date | null;
  userRoles: Array<{
    role: {
      name: string;
      rolePermissions: Array<{ permission: string }>;
    };
  }>;
  branchAssignments: Array<{ branchId: string }>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  // ── Login ────────────────────────────────────────────────────────────────
  async login(dto: LoginDto, ipAddress?: string) {
    const user: UserWithAuth | null = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: {
        userRoles: { include: { role: { include: { rolePermissions: true } } } },
        branchAssignments: true,
      },
    });

    const authFailed = () =>
      new UnauthorizedException('Invalid email or password');

    if (!user) throw authFailed();

    // Check account lockout
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException(
        `Account locked until ${user.lockedUntil.toISOString()}`,
      );
    }

    // Verify password
    const passwordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!passwordValid) {
      const maxFailures = this.config.get<number>('app.auth.maxFailedLogins') ?? 5;
      const lockoutMinutes = this.config.get<number>('app.auth.lockoutMinutes') ?? 15;
      const newCount = user.failedLoginCount + 1;
      const lockUntil =
        newCount >= maxFailures
          ? new Date(Date.now() + lockoutMinutes * 60 * 1000)
          : null;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: newCount,
          lockedUntil: lockUntil,
        },
      });

      await this.audit.log({
        actor: { id: user.id, email: user.email },
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        ipAddress,
      });

      throw authFailed();
    }

    if (!user.isActive) {
      throw new ForbiddenException('Account is deactivated');
    }

    // Reset failure count on success
    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const profile = this.buildProfile(user);
    const accessToken = this.signAccessToken(profile.payload);
    const refreshToken = await this.createRefreshToken(user.id, ipAddress);

    await this.audit.log({
      actor: { id: user.id, email: user.email },
      action: 'AUTH_LOGIN',
      entityType: 'user',
      entityId: user.id,
      ipAddress,
    });

    return { accessToken, refreshToken, user: profile.publicUser };
  }

  // ── Refresh (with rotation) ──────────────────────────────────────────────
  async refresh(plainToken: string, ipAddress?: string) {
    const tokenHash = this.hashToken(plainToken);

    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: tokenHash },
      include: {
        user: {
          include: {
            userRoles: { include: { role: { include: { rolePermissions: true } } } },
            branchAssignments: true,
          },
        },
      },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (!stored.user.isActive) {
      throw new ForbiddenException('Account is deactivated');
    }

    // Rotate: revoke old token atomically to prevent concurrent replay
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const profile = this.buildProfile(stored.user);
    const accessToken = this.signAccessToken(profile.payload);
    const newRefreshToken = await this.createRefreshToken(
      stored.user.id,
      ipAddress,
    );

    return { accessToken, refreshToken: newRefreshToken, user: profile.publicUser };
  }

  // ── Logout ───────────────────────────────────────────────────────────────
  async logout(plainToken: string, actor: UserPayload) {
    if (plainToken) {
      const tokenHash = this.hashToken(plainToken);
      await this.prisma.refreshToken.updateMany({
        where: { token: tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'AUTH_LOGOUT',
      entityType: 'user',
      entityId: actor.sub,
    });

    return { message: 'Logged out successfully' };
  }

  // ── Get current user profile ─────────────────────────────────────────────
  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        mustChangePassword: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { select: { role: { select: { name: true } } } },
        branchAssignments: {
          select: { branch: { select: { id: true, name: true } } },
        },
      },
    });

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  // ── Change password ──────────────────────────────────────────────────────
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    ipAddress?: string,
  ) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });

    const valid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!valid) throw new ForbiddenException('Current password is incorrect');

    const newHash = await argon2.hash(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash, mustChangePassword: false },
    });

    await this.audit.log({
      actor: { id: userId, email: user.email },
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'user',
      entityId: userId,
      ipAddress,
    });

    return { message: 'Password changed successfully' };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────
  private buildProfile(user: UserWithAuth): {
    payload: UserPayload;
    publicUser: Record<string, unknown>;
  } {
    const roles: string[] = user.userRoles.map((ur) => ur.role.name);
    const permissions: string[] = [
      ...new Set(
        user.userRoles.flatMap((ur) =>
          ur.role.rolePermissions.map((rp) => rp.permission),
        ),
      ),
    ];
    const assignedBranchIds: string[] = user.branchAssignments.map(
      (a) => a.branchId,
    );
    const isGlobalScope = roles.some((r) => GLOBAL_SCOPE_ROLES.has(r));

    return {
      payload: {
        sub: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        roles,
        permissions,
        assignedBranchIds,
        isGlobalScope,
      },
      publicUser: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        roles,
        permissions,
        assignedBranchIds,
        isGlobalScope,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
    };
  }

  private signAccessToken(payload: UserPayload): string {
    const secret = this.config.get<string>('app.jwt.accessSecret');
    const expiresIn = this.config.get<string>('app.jwt.accessExpiresIn') ?? '15m';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this.jwt.sign(payload as any, { secret, expiresIn } as any);
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async createRefreshToken(
    userId: string,
    ipAddress?: string,
  ): Promise<string> {
    const plain = randomBytes(32).toString('hex');
    const hashed = this.hashToken(plain);
    const refreshDays = 7;

    await this.prisma.refreshToken.create({
      data: {
        userId,
        token: hashed,
        expiresAt: new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000),
        ipAddress: ipAddress ?? null,
      },
    });

    return plain;
  }
}
