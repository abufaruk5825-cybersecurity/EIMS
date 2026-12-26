import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import {
  UpsertSettingDto,
  BulkUpsertSettingsDto,
  CreateTaxRateDto,
  UpdateTaxRateDto,
} from './dto/settings.dto';

/** Keys that must never be directly exposed (contain no secrets here, but guard for forward-compatibility) */
const SENSITIVE_KEYS = new Set<string>([]);

/** Default settings seeded when the system is first configured */
export const DEFAULT_SETTINGS: Record<string, { value: string; dataType: string }> = {
  currency: { value: 'USD', dataType: 'string' },
  currencySymbol: { value: '$', dataType: 'string' },
  timezone: { value: 'UTC', dataType: 'string' },
  taxMode: { value: 'EXCLUSIVE', dataType: 'string' },
  discountThreshold: { value: '10', dataType: 'number' },
  invoicePrefix: { value: 'INV', dataType: 'string' },
  receiptPrefix: { value: 'RET', dataType: 'string' },
  quotationPrefix: { value: 'QUO', dataType: 'string' },
  orderPrefix: { value: 'ORD', dataType: 'string' },
  repairPrefix: { value: 'RPR', dataType: 'string' },
  repairInvoicePrefix: { value: 'RPI', dataType: 'string' },
  poPrefix: { value: 'PO', dataType: 'string' },
  maxFailedLogins: { value: '5', dataType: 'number' },
  lockoutMinutes: { value: '15', dataType: 'number' },
  seq_retail_receipt: { value: '0', dataType: 'number' },
  seq_wholesale_quote: { value: '0', dataType: 'number' },
  seq_wholesale_order: { value: '0', dataType: 'number' },
  seq_wholesale_inv: { value: '0', dataType: 'number' },
  seq_repair_job: { value: '0', dataType: 'number' },
  seq_repair_inv: { value: '0', dataType: 'number' },
  seq_purchase_order: { value: '0', dataType: 'number' },
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Read all settings ─────────────────────────────────────────────────────

  async findAll() {
    const rows = await this.prisma.setting.findMany({
      orderBy: { key: 'asc' },
    });

    return rows
      .filter((r) => !SENSITIVE_KEYS.has(r.key))
      .map((r) => ({ key: r.key, value: r.value, dataType: r.dataType }));
  }

  async findOne(key: string) {
    const setting = await this.prisma.setting.findUnique({ where: { key } });
    if (!setting) throw new NotFoundException(`Setting '${key}' not found`);
    return { key: setting.key, value: setting.value, dataType: setting.dataType };
  }

  // ── Upsert a single setting ───────────────────────────────────────────────

  async upsert(dto: UpsertSettingDto, actor: UserPayload) {
    const before = await this.prisma.setting.findUnique({ where: { key: dto.key } });

    const setting = await this.prisma.setting.upsert({
      where: { key: dto.key },
      create: {
        key: dto.key,
        value: dto.value,
        dataType: dto.dataType ?? 'string',
        updatedById: actor.sub,
      },
      update: {
        value: dto.value,
        dataType: dto.dataType ?? 'string',
        updatedById: actor.sub,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'SETTING_UPDATED',
      entityType: 'setting',
      entityId: dto.key,
      beforeData: before ? { value: before.value } : null,
      afterData: { value: dto.value },
    });

    return { key: setting.key, value: setting.value };
  }

  // ── Bulk upsert ───────────────────────────────────────────────────────────

  async bulkUpsert(dto: BulkUpsertSettingsDto, actor: UserPayload) {
    const results: Array<{ key: string; value: string }> = [];

    for (const s of dto.settings) {
      const result = await this.upsert(s, actor);
      results.push(result);
    }

    return { updated: results.length, settings: results };
  }

  // ── Seed default settings (idempotent) ────────────────────────────────────

  async seedDefaults(actor: UserPayload) {
    const existing = await this.prisma.setting.findMany({
      select: { key: true },
    });
    const existingKeys = new Set(existing.map((e) => e.key));

    const toCreate = Object.entries(DEFAULT_SETTINGS)
      .filter(([key]) => !existingKeys.has(key))
      .map(([key, { value, dataType }]) => ({
        key,
        value,
        dataType,
        updatedById: actor.sub,
      }));

    if (toCreate.length > 0) {
      await this.prisma.setting.createMany({ data: toCreate });
    }

    return {
      created: toCreate.length,
      skipped: Object.keys(DEFAULT_SETTINGS).length - toCreate.length,
    };
  }

  // ── Tax rates ─────────────────────────────────────────────────────────────

  async findAllTaxRates() {
    return this.prisma.taxRate.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createTaxRate(dto: CreateTaxRateDto, actor: UserPayload) {
    const taxRate = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.taxRate.updateMany({ data: { isDefault: false } });
      }
      return tx.taxRate.create({
        data: {
          name: dto.name,
          rate: String(dto.rate),
          isInclusive: dto.isInclusive ?? false,
          isDefault: dto.isDefault ?? false,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'TAX_RATE_CREATED',
      entityType: 'taxRate',
      entityId: taxRate.id,
      afterData: { name: taxRate.name, rate: String(taxRate.rate) },
    });

    return taxRate;
  }

  async updateTaxRate(id: string, dto: UpdateTaxRateDto, actor: UserPayload) {
    const existing = await this.prisma.taxRate.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Tax rate not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.taxRate.updateMany({ data: { isDefault: false } });
      }
      return tx.taxRate.update({
        where: { id },
        data: {
          name: dto.name,
          rate: dto.rate !== undefined ? String(dto.rate) : undefined,
          isInclusive: dto.isInclusive,
          isDefault: dto.isDefault,
          isActive: dto.isActive,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'TAX_RATE_UPDATED',
      entityType: 'taxRate',
      entityId: id,
      afterData: { name: updated.name },
    });

    return updated;
  }
}

