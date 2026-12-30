import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import { CreateUserDto, UpdateUserDto } from './dto/create-user.dto';

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  userRoles: { select: { role: { select: { id: true, name: true } } } },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(pagination: PaginationDto, search?: string) {
    const where = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' as const } },
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : undefined;

    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: userSelect,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((u) => ({
        ...u,
        roles: u.userRoles.map((ur) => ur.role.name),
      })),
      meta: buildMeta(total, page, limit),
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...userSelect,
        branchAssignments: {
          select: { branch: { select: { id: true, name: true } } },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(dto: CreateUserDto, actor: UserPayload) {
    const email = dto.email.toLowerCase();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }

    // Validate role names before creating anything
    const roleNames = dto.roleNames ?? [];
    const roles = await this.prisma.role.findMany({
      where: { name: { in: roleNames } },
      select: { id: true, name: true },
    });
    const foundNames = new Set(roles.map((r) => r.name));
    const missing = roleNames.filter((r) => !foundNames.has(r));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown roles: ${missing.join(', ')}`);
    }

    const passwordHash = await argon2.hash(dto.password);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          mustChangePassword: true,
        },
        select: userSelect,
      });

      if (roles.length > 0) {
        await tx.userRole.createMany({
          data: roles.map((r) => ({
            userId: created.id,
            roleId: r.id,
            assignedBy: actor.sub,
          })),
        });
      }

      return { ...created, roles: roles.map((r) => r.name) };
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      afterData: { email, roles: user.roles },
    });

    return user;
  }

  async update(id: string, dto: UpdateUserDto, actor: UserPayload) {
    const before = await this.prisma.user.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('User not found');

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
      },
      select: userSelect,
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: id,
      beforeData: {
        firstName: before.firstName,
        lastName: before.lastName,
        phone: before.phone,
      },
      afterData: { firstName: user.firstName, lastName: user.lastName, phone: user.phone },
    });

    return user;
  }

  async deactivate(id: string, actor: UserPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: { select: { name: true } } } } },
    });
    if (!user) throw new NotFoundException('User not found');
    if (id === actor.sub) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    const isAdmin = (user.userRoles ?? []).some((ur) => ur.role.name === 'ADMIN');
    if (isAdmin) {
      const otherActiveAdmins = await this.prisma.userRole.count({
        where: {
          role: { name: 'ADMIN' },
          user: { isActive: true, id: { not: id } },
        },
      });
      if (otherActiveAdmins === 0) {
        throw new BadRequestException(
          'Cannot deactivate the last active ADMIN account',
        );
      }
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { isActive: false },
        select: userSelect,
      }),
      // Revoke all sessions immediately
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'USER_DEACTIVATED',
      entityType: 'user',
      entityId: id,
      afterData: { email: user.email },
    });

    return { id, isActive: false };
  }

  async activate(id: string, actor: UserPayload) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    await this.prisma.user.update({
      where: { id },
      data: { isActive: true, failedLoginCount: 0, lockedUntil: null },
      select: userSelect,
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'USER_ACTIVATED',
      entityType: 'user',
      entityId: id,
      afterData: { email: user.email },
    });

    return { id, isActive: true };
  }

  async assignRoles(id: string, roleNames: string[], actor: UserPayload) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User not found');

    const roles = await this.prisma.role.findMany({
      where: { name: { in: roleNames } },
      select: { id: true, name: true },
    });
    const foundNames = new Set(roles.map((r) => r.name));
    const missing = roleNames.filter((r) => !foundNames.has(r));
    if (missing.length > 0) {
      throw new BadRequestException(`Unknown roles: ${missing.join(', ')}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.userRole.findMany({
        where: { userId: id },
        select: { roleId: true },
      });
      const existingIds = new Set(existing.map((e) => e.roleId));

      const toAdd = roles.filter((r) => !existingIds.has(r.id));
      const keepIds = new Set(roles.map((r) => r.id));
      const toRemove = [...existingIds].filter((rid) => !keepIds.has(rid));

      if (toRemove.length > 0 && !roleNames.includes('ADMIN')) {
        const removingAdmin = await tx.role.findFirst({
          where: { id: { in: toRemove }, name: 'ADMIN' },
          select: { id: true },
        });
        if (removingAdmin) {
          const otherActiveAdmins = await tx.userRole.count({
            where: {
              role: { name: 'ADMIN' },
              user: { isActive: true, id: { not: id } },
            },
          });
          if (otherActiveAdmins === 0) {
            throw new BadRequestException(
              'Cannot remove the ADMIN role from the last active ADMIN account',
            );
          }
        }
      }

      if (toRemove.length > 0) {
        await tx.userRole.deleteMany({
          where: { userId: id, roleId: { in: toRemove } },
        });
      }
      if (toAdd.length > 0) {
        await tx.userRole.createMany({
          data: toAdd.map((r) => ({
            userId: id,
            roleId: r.id,
            assignedBy: actor.sub,
          })),
        });
      }

      return tx.user.findUnique({ where: { id }, select: userSelect });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'USER_ROLES_ASSIGNED',
      entityType: 'user',
      entityId: id,
      afterData: { roles: roleNames },
    });

    return {
      id,
      roles: (updated?.userRoles ?? []).map((ur) => ur.role.name),
    };
  }
}
