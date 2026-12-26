import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  UpdateCreditDto,
  UpsertCustomerCreditLimitDto,
} from './dto/customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(pagination: PaginationDto, search?: string, type?: string) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      isActive: true,
      isWalkIn: false,
      ...(type ? { type: type as never } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { phone: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, customers] = await this.prisma.$transaction([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          type: true,
          phone: true,
          email: true,
          address: true,
          priceTier: true,
          creditLimit: true,
          creditCurrency: true,
          paymentTermDays: true,
          creditLimits: {
            select: {
              id: true,
              currency: true,
              creditLimit: true,
              paymentTermDays: true,
            },
            orderBy: { currency: 'asc' },
          },
          isActive: true,
          createdAt: true,
        },
      }),
    ]);

    return { data: customers, meta: buildMeta(total, page, limit) };
  }

  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        creditLimits: {
          orderBy: { currency: 'asc' },
        },
        _count: {
          select: { sales: true, salesOrders: true, repairJobs: true },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async create(dto: CreateCustomerDto, actor: UserPayload) {
    const customer = await this.prisma.customer.create({
      data: {
        name: dto.name,
        type: (dto.type ?? 'RETAIL') as never,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxNumber: dto.taxNumber,
        priceTier: (dto.priceTier ?? 'RETAIL') as never,
        creditLimit: dto.creditLimit ?? '0',
        ...(dto.creditCurrency !== undefined ? { creditCurrency: dto.creditCurrency } : {}),
        paymentTermDays: dto.paymentTermDays ?? 0,
        isWalkIn: false,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_CREATED',
      entityType: 'customer',
      entityId: customer.id,
      afterData: { name: customer.name, type: customer.type },
    });

    return customer;
  }

  async update(id: string, dto: UpdateCustomerDto, actor: UserPayload) {
    const before = await this.prisma.customer.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Customer not found');

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        name: dto.name,
        type: dto.type as never,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        taxNumber: dto.taxNumber,
        priceTier: dto.priceTier as never,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_UPDATED',
      entityType: 'customer',
      entityId: id,
      beforeData: { name: before.name },
      afterData: { name: updated.name },
    });

    return updated;
  }

  async archive(id: string, actor: UserPayload) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    await this.prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_ARCHIVED',
      entityType: 'customer',
      entityId: id,
      afterData: { name: customer.name },
    });

    return { id, isActive: false };
  }

  async updateCredit(id: string, dto: UpdateCreditDto, actor: UserPayload) {
    const before = await this.prisma.customer.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Customer not found');

    const updated = await this.prisma.customer.update({
      where: { id },
      data: {
        creditLimit: dto.creditLimit,
        ...(dto.creditCurrency !== undefined ? { creditCurrency: dto.creditCurrency } : {}),
        paymentTermDays: dto.paymentTermDays,
      },
      select: { id: true, creditLimit: true, creditCurrency: true, paymentTermDays: true },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_CREDIT_UPDATED',
      entityType: 'customer',
      entityId: id,
      beforeData: {
        creditLimit: String(before.creditLimit),
        paymentTermDays: before.paymentTermDays,
      },
      afterData: {
        creditLimit: dto.creditLimit,
        paymentTermDays: dto.paymentTermDays,
      },
    });

    return updated;
  }

  async upsertCreditLimit(
    id: string,
    dto: UpsertCustomerCreditLimitDto,
    actor: UserPayload,
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');

    const record = await this.prisma.customerCreditLimit.upsert({
      where: {
        customerId_currency: {
          customerId: id,
          currency: dto.currency,
        },
      },
      create: {
        customerId: id,
        currency: dto.currency,
        creditLimit: dto.creditLimit,
        paymentTermDays: dto.paymentTermDays ?? 0,
      },
      update: {
        creditLimit: dto.creditLimit,
        ...(dto.paymentTermDays !== undefined
          ? { paymentTermDays: dto.paymentTermDays }
          : {}),
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CUSTOMER_CREDIT_LIMIT_UPSERTED',
      entityType: 'customer',
      entityId: id,
      afterData: {
        currency: dto.currency,
        creditLimit: dto.creditLimit,
        paymentTermDays: record.paymentTermDays,
      },
    });

    return record;
  }
}
