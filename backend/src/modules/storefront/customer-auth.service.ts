import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { CustomerPayload } from './customer-jwt.strategy';
import {
  CreateCustomerAddressDto,
  CustomerLoginDto,
  CustomerRegisterDto,
  UpdateCustomerAddressDto,
  UpdateCustomerProfileDto,
} from './dto/customer-auth.dto';

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  return {
    firstName: parts[0] || fullName.trim(),
    lastName: parts.slice(1).join(' ') || '',
  };
}

@Injectable()
export class CustomerAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private hashToken(plain: string): string {
    return createHash('sha256').update(plain).digest('hex');
  }

  private signAccessToken(payload: CustomerPayload): string {
    const secret = this.config.get<string>('app.customerJwt.accessSecret');
    const expiresIn = this.config.get<string>('app.customerJwt.accessExpiresIn') ?? '15m';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this.jwt.sign(payload as any, { secret, expiresIn } as any);
  }

  private async createRefreshToken(accountId: string, ipAddress?: string): Promise<string> {
    const plain = randomBytes(32).toString('hex');
    await this.prisma.customerRefreshToken.create({
      data: {
        customerAccountId: accountId,
        token: this.hashToken(plain),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        ipAddress: ipAddress ?? null,
      },
    });
    return plain;
  }

  private buildPublicCustomer(account: {
    id: string;
    customerId: string;
    email: string;
    phone: string | null;
    isEmailVerified: boolean;
    customer: { name: string };
  }) {
    const { firstName, lastName } = splitName(account.customer.name);
    const payload: CustomerPayload = {
      sub: account.id,
      customerId: account.customerId,
      email: account.email,
      firstName,
      lastName,
      aud: 'eims-customer',
      typ: 'customer',
    };
    return {
      payload,
      customer: {
        id: account.id,
        customerId: account.customerId,
        email: account.email,
        fullName: account.customer.name,
        phone: account.phone,
        isEmailVerified: account.isEmailVerified,
      },
    };
  }

  async mergeGuestCart(accountId: string, guestToken?: string) {
    if (!guestToken) return;
    const guestHash = this.hashToken(guestToken);
    const guestCart = await this.prisma.onlineCart.findUnique({
      where: { guestTokenHash: guestHash },
      include: { items: true },
    });
    if (!guestCart || guestCart.items.length === 0) return;

    await this.prisma.$transaction(async (tx) => {
      let userCart = await tx.onlineCart.findUnique({
        where: { customerAccountId: accountId },
      });
      if (!userCart) {
        userCart = await tx.onlineCart.create({
          data: {
            customerAccountId: accountId,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        });
      }

      for (const item of guestCart.items) {
        const existing = await tx.onlineCartItem.findUnique({
          where: { cartId_variantId: { cartId: userCart.id, variantId: item.variantId } },
        });
        if (existing) {
          await tx.onlineCartItem.update({
            where: { id: existing.id },
            data: { quantity: { increment: item.quantity } },
          });
        } else {
          await tx.onlineCartItem.create({
            data: {
              cartId: userCart.id,
              variantId: item.variantId,
              quantity: item.quantity,
            },
          });
        }
      }

      await tx.onlineCart.delete({ where: { id: guestCart.id } });
    });
  }

  async register(dto: CustomerRegisterDto, ipAddress?: string, guestCartToken?: string) {
    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone?.trim() || null;

    const existingEmail = await this.prisma.customerAccount.findUnique({ where: { email } });
    if (existingEmail) {
      throw new ConflictException('An account with this email already exists');
    }
    if (phone) {
      const existingPhone = await this.prisma.customerAccount.findUnique({ where: { phone } });
      if (existingPhone) {
        throw new ConflictException('An account with this phone number already exists');
      }
    }

    const passwordHash = await argon2.hash(dto.password);

    const account = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: {
          name: dto.fullName.trim(),
          email,
          phone,
          type: 'RETAIL',
          priceTier: 'RETAIL',
        },
      });
      return tx.customerAccount.create({
        data: {
          customerId: customer.id,
          email,
          phone,
          passwordHash,
        },
        include: { customer: { select: { name: true } } },
      });
    });

    await this.mergeGuestCart(account.id, guestCartToken);

    const { payload, customer } = this.buildPublicCustomer(account);
    const accessToken = this.signAccessToken(payload);
    const refreshToken = await this.createRefreshToken(account.id, ipAddress);

    await this.audit.log({
      actor: { id: account.id, email: account.email },
      action: 'CUSTOMER_REGISTERED',
      entityType: 'customerAccount',
      entityId: account.id,
      ipAddress,
    });

    return { accessToken, refreshToken, customer };
  }

  async login(dto: CustomerLoginDto, ipAddress?: string, guestCartToken?: string) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      include: { customer: { select: { name: true } } },
    });

    const authFailed = () => new UnauthorizedException('Invalid email or password');
    if (!account) throw authFailed();

    if (account.lockedUntil && account.lockedUntil > new Date()) {
      throw new ForbiddenException(`Account locked until ${account.lockedUntil.toISOString()}`);
    }

    const valid = await argon2.verify(account.passwordHash, dto.password);
    if (!valid) {
      const maxFailures = this.config.get<number>('app.auth.maxFailedLogins') ?? 5;
      const lockoutMinutes = this.config.get<number>('app.auth.lockoutMinutes') ?? 15;
      const nextCount = account.failedLoginCount + 1;
      await this.prisma.customerAccount.update({
        where: { id: account.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil:
            nextCount >= maxFailures
              ? new Date(Date.now() + lockoutMinutes * 60 * 1000)
              : null,
        },
      });
      throw authFailed();
    }

    if (!account.isActive) {
      throw new ForbiddenException('Customer account is deactivated');
    }

    await this.prisma.customerAccount.update({
      where: { id: account.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    await this.mergeGuestCart(account.id, guestCartToken);

    const { payload, customer } = this.buildPublicCustomer(account);
    const accessToken = this.signAccessToken(payload);
    const refreshToken = await this.createRefreshToken(account.id, ipAddress);

    return { accessToken, refreshToken, customer };
  }

  async refresh(plainToken: string, ipAddress?: string) {
    const stored = await this.prisma.customerRefreshToken.findUnique({
      where: { token: this.hashToken(plainToken) },
      include: {
        account: {
          include: { customer: { select: { name: true } } },
        },
      },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (!stored.account.isActive) {
      throw new ForbiddenException('Customer account is deactivated');
    }

    const revoked = await this.prisma.customerRefreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const { payload, customer } = this.buildPublicCustomer(stored.account);
    const accessToken = this.signAccessToken(payload);
    const refreshToken = await this.createRefreshToken(stored.account.id, ipAddress);

    return { accessToken, refreshToken, customer };
  }

  async logout(plainToken: string) {
    if (plainToken) {
      await this.prisma.customerRefreshToken.updateMany({
        where: { token: this.hashToken(plainToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { message: 'Logged out successfully' };
  }

  async getProfile(accountId: string) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id: accountId },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
      },
    });
    if (!account) throw new NotFoundException('Customer account not found');
    return {
      id: account.id,
      customerId: account.customerId,
      email: account.email,
      fullName: account.customer.name,
      phone: account.phone,
      isEmailVerified: account.isEmailVerified,
      addresses: account.addresses,
    };
  }

  async updateProfile(accountId: string, dto: UpdateCustomerProfileDto) {
    const account = await this.prisma.customerAccount.findUnique({
      where: { id: accountId },
    });
    if (!account) throw new NotFoundException('Customer account not found');

    if (dto.phone) {
      const conflict = await this.prisma.customerAccount.findFirst({
        where: { phone: dto.phone.trim(), id: { not: accountId } },
      });
      if (conflict) throw new ConflictException('Phone number already in use');
    }

    await this.prisma.$transaction([
      ...(dto.fullName || dto.phone !== undefined
        ? [
            this.prisma.customer.update({
              where: { id: account.customerId },
              data: {
                ...(dto.fullName ? { name: dto.fullName.trim() } : {}),
                ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
              },
            }),
          ]
        : []),
      ...(dto.phone !== undefined
        ? [
            this.prisma.customerAccount.update({
              where: { id: accountId },
              data: { phone: dto.phone.trim() || null },
            }),
          ]
        : []),
    ]);

    return this.getProfile(accountId);
  }

  async listAddresses(accountId: string) {
    return this.prisma.customerAddress.findMany({
      where: { customerAccountId: accountId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAddress(accountId: string, dto: CreateCustomerAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.customerAddress.updateMany({
          where: { customerAccountId: accountId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.create({
        data: {
          customerAccountId: accountId,
          label: dto.label?.trim() || null,
          recipientName: dto.recipientName.trim(),
          phone: dto.phone.trim(),
          region: dto.region.trim(),
          city: dto.city.trim(),
          subCity: dto.subCity?.trim() || null,
          streetAddress: dto.streetAddress.trim(),
          notes: dto.notes?.trim() || null,
          isDefault: dto.isDefault ?? false,
        },
      });
    });
  }

  async updateAddress(
    accountId: string,
    addressId: string,
    dto: UpdateCustomerAddressDto,
  ) {
    const existing = await this.prisma.customerAddress.findFirst({
      where: { id: addressId, customerAccountId: accountId },
    });
    if (!existing) throw new NotFoundException('Address not found');

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.customerAddress.updateMany({
          where: { customerAccountId: accountId, isDefault: true, id: { not: addressId } },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.update({
        where: { id: addressId },
        data: {
          ...(dto.label !== undefined ? { label: dto.label.trim() || null } : {}),
          ...(dto.recipientName !== undefined ? { recipientName: dto.recipientName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          ...(dto.region !== undefined ? { region: dto.region.trim() } : {}),
          ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
          ...(dto.subCity !== undefined ? { subCity: dto.subCity.trim() || null } : {}),
          ...(dto.streetAddress !== undefined ? { streetAddress: dto.streetAddress.trim() } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes.trim() || null } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
      });
    });
  }

  async deleteAddress(accountId: string, addressId: string) {
    const existing = await this.prisma.customerAddress.findFirst({
      where: { id: addressId, customerAccountId: accountId },
    });
    if (!existing) throw new NotFoundException('Address not found');
    await this.prisma.customerAddress.delete({ where: { id: addressId } });
    return { deleted: true };
  }
}
