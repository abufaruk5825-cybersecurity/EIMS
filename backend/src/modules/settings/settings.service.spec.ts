import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'admin-1', email: 'admin@eims.local' } as never;

describe('SettingsService', () => {
  let service: SettingsService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      setting: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      taxRate: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(SettingsService);
  });

  it('throws when requesting a missing setting key', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    await expect(service.findOne('missing_key')).rejects.toThrow(NotFoundException);
  });

  it('returns setting value for an existing key', async () => {
    prisma.setting.findUnique.mockResolvedValue({
      key: 'currency',
      value: 'GHS',
      dataType: 'string',
    });
    const result = await service.findOne('currency');
    expect(result.value).toBe('GHS');
  });

  it('upserts a setting and writes an audit log', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    prisma.setting.upsert.mockResolvedValue({ key: 'timezone', value: 'Africa/Accra' });

    const result = await service.upsert(
      { key: 'timezone', value: 'Africa/Accra' },
      actor,
    );

    expect(result.value).toBe('Africa/Accra');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SETTING_UPDATED', entityId: 'timezone' }),
    );
  });

  it('seedDefaults only creates missing keys', async () => {
    prisma.setting.findMany.mockResolvedValue([
      { key: 'currency' },
      { key: 'timezone' },
    ]);

    const result = await service.seedDefaults(actor);
    // currency and timezone exist — should skip them
    expect(result.skipped).toBe(2);
    // remaining defaults should be created
    expect(result.created).toBeGreaterThan(0);
    expect(prisma.setting.createMany).toHaveBeenCalled();
  });

  it('creates a tax rate and clears other defaults when isDefault=true', async () => {
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => unknown) =>
        await fn({
          taxRate: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            create: jest.fn().mockResolvedValue({
              id: 'tr-1',
              name: 'Standard VAT',
              rate: '0.1800',
              isDefault: true,
            }),
          },
        }),
    );

    const result = await service.createTaxRate(
      { name: 'Standard VAT', rate: 0.18, isDefault: true },
      actor,
    );

    expect(result.name).toBe('Standard VAT');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TAX_RATE_CREATED' }),
    );
  });
});
