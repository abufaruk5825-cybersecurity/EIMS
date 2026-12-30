/**
 * Phase 9 — Repair complete workflow tests (Area 10)
 * Full intake → diagnosis → approve → reserve → consume → invoice → collect
 */
import { Test } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { RepairService } from './repair.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const tech = { sub: 'tech-1', email: 'tech@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;
const desk = { sub: 'desk-1', email: 'desk@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

const makeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1', jobNumber: 'RPR-000001',
  status: 'INTAKE_RECEIVED',
  deviceBrand: 'Samsung', deviceModel: 'Galaxy S24',
  labourCharge: { toString: () => '0' },
  estimatedTotal: { toString: () => '0' },
  parts: [], invoices: [],
  ...overrides,
});

describe('RepairService — Workflow', () => {
  let service: RepairService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      customer: { findUnique: jest.fn() },
      branch: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
      productVariant: { findMany: jest.fn().mockResolvedValue([]) },
      repairJob: {
        findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0), create: jest.fn(), update: jest.fn(),
      },
      repairJobPart: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      repairInvoice: {
        findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(), update: jest.fn(),
      },
      repairPayment: { create: jest.fn() },
      stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }),
        findFirst: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }) },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    const ref = await Test.createTestingModule({
      providers: [
        RepairService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = ref.get(RepairService);
  });

  describe('WFLOW-RPR-01: state machine transitions', () => {
    it('allows INTAKE_RECEIVED → AWAITING_DIAGNOSIS', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'INTAKE_RECEIVED' }));
      prisma.repairJob.update.mockResolvedValue(makeJob({ status: 'AWAITING_DIAGNOSIS' }));
      const r = await service.updateStatus('job-1', { status: 'AWAITING_DIAGNOSIS' } as never, tech);
      expect(r.status).toBe('AWAITING_DIAGNOSIS');
    });

    it('blocks INTAKE_RECEIVED → COLLECTED (skips states)', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'INTAKE_RECEIVED' }));
      await expect(service.updateStatus('job-1', { status: 'COLLECTED' } as never, desk))
        .rejects.toThrow(BadRequestException);
    });

    it('blocks any transition from COLLECTED (terminal state)', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'COLLECTED', parts: [] }));
      await expect(service.updateStatus('job-1', { status: 'IN_REPAIR' } as never, tech))
        .rejects.toThrow(BadRequestException);
    });
  });

  describe('WFLOW-RPR-02: diagnosis', () => {
    it('advances to AWAITING_CUSTOMER_APPROVAL after diagnosis', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'AWAITING_DIAGNOSIS' }));
      prisma.repairJob.update.mockResolvedValue(
        makeJob({ status: 'AWAITING_CUSTOMER_APPROVAL', labourCharge: { toString: () => '45.00' } }),
      );
      const r = await service.recordDiagnosis(
        'job-1', { diagnosisNotes: 'Cracked screen', labourCharge: '45.00' } as never, tech,
      );
      expect(r.status).toBe('AWAITING_CUSTOMER_APPROVAL');
    });

    it('rejects diagnosis on IN_REPAIR job', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'IN_REPAIR' }));
      await expect(
        service.recordDiagnosis('job-1', { diagnosisNotes: 'x', labourCharge: '0' } as never, tech),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('WFLOW-RPR-03: invoice and payment', () => {
    it('invoice total = labour + parts cost', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({
        status: 'READY_FOR_COLLECTION',
        labourCharge: { toString: () => '45.0000' },
        parts: [
          { movementType: 'CONSUMPTION', quantity: { toString: () => '1' }, unitCostSnapshot: { toString: () => '85.0000' } },
        ],
        invoices: [],
      }));

      prisma.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
        await fn({
          $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq', value: '10' }]),
          $executeRaw: jest.fn(),
          repairInvoice: { create: jest.fn().mockResolvedValue({
            id: 'inv-1', invoiceNumber: 'RPI-000011',
            partsTotal: '85.0000', labourCharge: '45.0000',
            taxTotal: '0.0000', total: '130.0000',
          }) },
        }),
      );

      const result = await service.createInvoice('job-1', {} as never, desk);
      expect(String(result.total)).toBe('130.0000');
    });

    it('rejects invoice generation when job is not READY_FOR_COLLECTION', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({ status: 'IN_REPAIR', invoices: [] }));
      await expect(service.createInvoice('job-1', {} as never, desk)).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate invoice when active one already exists', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({
        status: 'READY_FOR_COLLECTION', parts: [],
        invoices: [{ id: 'inv-old', status: 'ISSUED', invoiceNumber: 'RPI-000001' }],
      }));
      await expect(service.createInvoice('job-1', {} as never, desk)).rejects.toThrow(ConflictException);
    });
  });

  describe('WFLOW-RPR-04: close job', () => {
    it('requires all invoices paid before closing', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({
        status: 'READY_FOR_COLLECTION',
        invoices: [{ id: 'inv-1', status: 'ISSUED', invoiceNumber: 'RPI-000001' }],
      }));
      await expect(service.closeJob('job-1', {} as never, desk)).rejects.toThrow(BadRequestException);
    });

    it('closes job and records warranty expiry', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(makeJob({
        status: 'READY_FOR_COLLECTION',
        invoices: [{ id: 'inv-1', status: 'PAID', invoiceNumber: 'RPI-000001' }],
      }));
      prisma.repairJob.update.mockResolvedValue({ id: 'job-1', status: 'COLLECTED' });

      const result = await service.closeJob(
        'job-1',
        { warrantyExpiresAt: '2027-01-01', technicianNotes: 'Screen replaced' } as never,
        desk,
      );
      expect(result.status).toBe('COLLECTED');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REPAIR_JOB_CLOSED' }),
      );
    });
  });

  describe('WFLOW-RPR-05: warranty check', () => {
    it('reports ACTIVE warranty when within expiry date', async () => {
      prisma.repairJob.findUnique.mockResolvedValue({
        id: 'job-1', jobNumber: 'RPR-000001',
        status: 'COLLECTED',
        deviceBrand: 'Samsung', deviceModel: 'S24',
        deviceSerial: null, collectedAt: new Date(),
        warrantyExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
      const result = await service.checkWarranty('job-1');
      expect(result.warrantyStatus).toBe('ACTIVE');
      expect(result.isUnderWarranty).toBe(true);
    });

    it('reports EXPIRED warranty when past expiry date', async () => {
      prisma.repairJob.findUnique.mockResolvedValue({
        id: 'job-2', jobNumber: 'RPR-000002',
        status: 'COLLECTED',
        deviceBrand: 'Apple', deviceModel: 'iPhone 15',
        deviceSerial: null, collectedAt: new Date(),
        warrantyExpiresAt: new Date(Date.now() - 1000),
      });
      const result = await service.checkWarranty('job-2');
      expect(result.warrantyStatus).toBe('EXPIRED');
      expect(result.isUnderWarranty).toBe(false);
    });

    it('reports NO_WARRANTY when no warranty was set', async () => {
      prisma.repairJob.findUnique.mockResolvedValue({
        id: 'job-3', jobNumber: 'RPR-000003',
        status: 'COLLECTED',
        deviceBrand: 'HP', deviceModel: 'EliteBook',
        deviceSerial: null, collectedAt: new Date(),
        warrantyExpiresAt: null,
      });
      const result = await service.checkWarranty('job-3');
      expect(result.warrantyStatus).toBe('NO_WARRANTY');
    });
  });
});
