import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';
import { ALL_PERMISSIONS } from './role-catalog';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll() {
    const roles = await this.prisma.role.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        description: true,
        isSystem: true,
        createdAt: true,
        rolePermissions: { select: { permission: true } },
      },
    });
    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      createdAt: r.createdAt,
      permissions: r.rolePermissions.map((p) => p.permission).sort(),
    }));
  }

  async permissionsCatalog() {
    return { permissions: ALL_PERMISSIONS };
  }

  async findOne(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    const perms = await this.prisma.rolePermission.findMany({
      where: { roleId: id },
      select: { permission: true },
    });
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: perms.map((p) => p.permission).sort(),
    };
  }

  async create(dto: CreateRoleDto, actor: UserPayload) {
    const name = dto.name.trim().toUpperCase();
    const existing = await this.prisma.role.findUnique({ where: { name } });
    if (existing) throw new ConflictException('A role with this name exists');

    this.validatePermissions(dto.permissions ?? []);

    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          name,
          description: dto.description,
          isSystem: false,
        },
      });
      if ((dto.permissions ?? []).length > 0) {
        await tx.rolePermission.createMany({
          data: (dto.permissions ?? []).map((p) => ({
            roleId: created.id,
            permission: p,
          })),
        });
      }
      return created;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'ROLE_CREATED',
      entityType: 'role',
      entityId: role.id,
      afterData: { name, permissions: dto.permissions ?? [] },
    });

    return role;
  }

  async update(id: string, dto: UpdateRoleDto, actor: UserPayload) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.name === 'ADMIN') {
      throw new BadRequestException('The ADMIN role cannot be modified');
    }

    this.validatePermissions(dto.permissions ?? []);

    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await tx.role.update({
        where: { id },
        data: { description: dto.description },
      });

      if (dto.permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        if (dto.permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: dto.permissions.map((p) => ({
              roleId: id,
              permission: p,
            })),
          });
        }
      }
      return r;
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'ROLE_UPDATED',
      entityType: 'role',
      entityId: id,
      afterData: { permissions: dto.permissions ?? undefined },
    });

    return updated;
  }

  async remove(id: string, actor: UserPayload) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { userRoles: true } } },
    });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) {
      throw new BadRequestException('System roles cannot be deleted');
    }
    if (role._count.userRoles > 0) {
      throw new BadRequestException(
        'Role is still assigned to users — unassign it first',
      );
    }

    await this.prisma.role.delete({ where: { id } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'ROLE_DELETED',
      entityType: 'role',
      entityId: id,
      afterData: { name: role.name },
    });

    return { id, deleted: true };
  }

  private validatePermissions(permissions: string[]) {
    const known = new Set(ALL_PERMISSIONS);
    const unknown = permissions.filter((p) => !known.has(p));
    if (unknown.length > 0) {
      throw new BadRequestException(`Unknown permissions: ${unknown.join(', ')}`);
    }
  }
}
