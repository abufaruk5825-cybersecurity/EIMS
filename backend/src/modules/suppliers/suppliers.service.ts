import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import { CreateSupplierDto, UpdateSupplierDto } from './dto/supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(pagination: PaginationDto, search?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { contactPerson: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, suppliers] = await this.prisma.$transaction([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          contactPerson: true,
          phone: true,
          email: true,
          address: true,
          taxNumber: true,
          paymentTermDays: true,
          isActive: true,
          createdAt: true,
        },
      }),
    ]);

    return { data: suppliers, meta: buildMeta(total, page, limit) };
  }

  async findOne(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        _count: {
          select: { purchaseOrders: true, supplierInvoices: true },
        },
      },
    });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  async create(dto: CreateSupplierDto, actor: UserPayload) {
    const existing = await this.prisma.supplier.findFirst({
      where: { name: dto.name, isActive: true },
    });
    if (existing) {
      throw new ConflictException('A supplier with this name already exists');
    }

    const supplier = await this.prisma.supplier.create({
      data: {
        name: dto.name,
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxNumber: dto.taxNumber,
        paymentTermDays: dto.paymentTermDays ?? 30,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_CREATED',
      entityType: 'supplier',
      entityId: supplier.id,
      afterData: { name: supplier.name },
    });

    return supplier;
  }

  async update(id: string, dto: UpdateSupplierDto, actor: UserPayload) {
    const before = await this.prisma.supplier.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Supplier not found');

    if (dto.name && dto.name !== before.name) {
      const conflict = await this.prisma.supplier.findFirst({
        where: { name: dto.name, isActive: true, id: { not: id } },
      });
      if (conflict) throw new ConflictException('Supplier name already exists');
    }

    const updated = await this.prisma.supplier.update({
      where: { id },
      data: {
        name: dto.name,
        contactPerson: dto.contactPerson,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxNumber: dto.taxNumber,
        paymentTermDays: dto.paymentTermDays,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_UPDATED',
      entityType: 'supplier',
      entityId: id,
      beforeData: { name: before.name },
      afterData: { name: updated.name },
    });

    return updated;
  }

  async archive(id: string, actor: UserPayload) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException('Supplier not found');

    await this.prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SUPPLIER_ARCHIVED',
      entityType: 'supplier',
      entityId: id,
      afterData: { name: supplier.name },
    });

    return { id, isActive: false };
  }
}
