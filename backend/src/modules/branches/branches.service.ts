import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { assertBranchAccess } from '../../common/utils/branch-scope.util';
import {
  CreateBranchDto,
  UpdateBranchDto,
  CreateWarehouseDto,
  UpdateWarehouseDto,
} from './dto/branch.dto';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Branches ──────────────────────────────────────────────────────────────

  async findAllBranches(withInactive?: boolean, actor?: UserPayload) {
    const isGlobal = !actor || actor.isGlobalScope;
    const assigned = actor?.assignedBranchIds ?? [];
    if (!isGlobal && assigned.length === 0) {
      return [];
    }

    return this.prisma.branch.findMany({
      where: {
        ...(withInactive ? {} : { isActive: true }),
        ...(!isGlobal ? { id: { in: assigned } } : {}),
      },
      orderBy: { name: 'asc' },
      include: {
        warehouses: {
          where: { isActive: true },
          select: { id: true, name: true, isDefault: true, isOnlineFulfillment: true },
          orderBy: { name: 'asc' },
        },
        _count: { select: { warehouses: true } },
      },
    });
  }

  async findOneBranch(id: string, actor?: UserPayload) {
    assertBranchAccess(actor, id, 'branch');
    const branch = await this.prisma.branch.findUnique({
      where: { id },
      include: {
        warehouses: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
        },
      },
    });
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  async createBranch(dto: CreateBranchDto, actor: UserPayload) {
    const branch = await this.prisma.branch.create({
      data: {
        name: dto.name,
        address: dto.address,
        phone: dto.phone,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BRANCH_CREATED',
      entityType: 'branch',
      entityId: branch.id,
      afterData: { name: branch.name },
    });

    return branch;
  }

  async updateBranch(id: string, dto: UpdateBranchDto, actor: UserPayload) {
    const before = await this.prisma.branch.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Branch not found');

    const updated = await this.prisma.branch.update({
      where: { id },
      data: {
        name: dto.name,
        address: dto.address,
        phone: dto.phone,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BRANCH_UPDATED',
      entityType: 'branch',
      entityId: id,
      beforeData: { name: before.name },
      afterData: { name: updated.name },
    });

    return updated;
  }

  // ── Warehouses ────────────────────────────────────────────────────────────

  async findAllWarehouses(branchId?: string, actor?: UserPayload) {
    const isGlobal = !actor || actor.isGlobalScope;
    const assigned = actor?.assignedBranchIds ?? [];

    if (branchId && !isGlobal && !assigned.includes(branchId)) {
      throw new ForbiddenException('You do not have access to warehouses for this branch');
    }
    if (!branchId && !isGlobal && assigned.length === 0) {
      return [];
    }

    return this.prisma.warehouse.findMany({
      where: {
        isActive: true,
        ...(branchId
          ? { branchId }
          : !isGlobal
            ? { branchId: { in: assigned } }
            : {}),
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      include: {
        branch: { select: { id: true, name: true } },
      },
    });
  }

  async createWarehouse(dto: CreateWarehouseDto, actor: UserPayload) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: dto.branchId },
    });
    if (!branch) throw new BadRequestException('Branch not found');

    const warehouse = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        // Clear existing default for this branch
        await tx.warehouse.updateMany({
          where: { branchId: dto.branchId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.warehouse.create({
        data: {
          branchId: dto.branchId,
          name: dto.name,
          isDefault: dto.isDefault ?? false,
          isOnlineFulfillment: dto.isOnlineFulfillment ?? false,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'WAREHOUSE_CREATED',
      entityType: 'warehouse',
      entityId: warehouse.id,
      afterData: { name: warehouse.name, branchId: dto.branchId },
    });

    return warehouse;
  }

  async updateWarehouse(id: string, dto: UpdateWarehouseDto, actor: UserPayload) {
    const before = await this.prisma.warehouse.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Warehouse not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.warehouse.updateMany({
          where: { branchId: before.branchId, isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }
      return tx.warehouse.update({
        where: { id },
        data: {
          name: dto.name,
          isDefault: dto.isDefault,
          isOnlineFulfillment: dto.isOnlineFulfillment,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'WAREHOUSE_UPDATED',
      entityType: 'warehouse',
      entityId: id,
      afterData: { name: updated.name },
    });

    return updated;
  }

  async archiveWarehouse(id: string, actor: UserPayload) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { id } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');

    if (warehouse.isDefault) {
      throw new BadRequestException(
        'Cannot archive the default warehouse — designate another as default first',
      );
    }

    await this.prisma.warehouse.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'WAREHOUSE_ARCHIVED',
      entityType: 'warehouse',
      entityId: id,
      afterData: { name: warehouse.name },
    });

    return { id, isActive: false };
  }
}
