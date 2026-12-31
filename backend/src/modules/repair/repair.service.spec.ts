import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { RepairService } from './repair.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'tech-1', email: 'tech@eims.local', assignedBranchIds: ['b-1'], isGlobalScope: true } as never;

const makeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  jobNumber: 'RPR-000001',
  status: 'INTAKE_RECEIVED',
  deviceBrand: 'Samsung',
  deviceModel: 'Galaxy S24',
  labourCharge: { toString: () => '0' },
  estimatedTotal: { toString: () => '0' },
  parts: [],
  invoices: [],
  ...overrides,
});

describe('RepairService', () => {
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
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      repairJobPart: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      repairInvoice: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
      },
      repairPayment: { create: jest.fn() },
      stockMovement: {
        create: jest.fn().mockResolvedValue({ id: 'mv-1' }),
        findFirst: jest.fn().mockResolvedValue({ warehouseId: 'wh-1' }),
      },
      $transaction: jest.fn(),
      $queryRaw: jest.fn(),
      $executeRaw: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        RepairService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(RepairService);
  });

  describe('create', () => {
    it('rejects when customer does not exist', async () => {
      prisma.customer.findUnique.mockResolvedValue(null);
      prisma.branch.findUnique.mockResolvedValue({ id: 'b-1' });

      await expect(
        service.create(
          {
            customerId: 'cust-missing',
            branchId: 'b-1',
            deviceBrand: 'Samsung',
            deviceModel: 'Galaxy S24',
            reportedFault: 'Screen cracked',
          } as never,
          actor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('creates a job card with status INTAKE_RECEIVED', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'cust-1' });
      prisma.branch.findUnique.mockResolvedValue({ id: 'b-1' });

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '1' }]),
            $executeRaw: jest.fn(),
            repairJob: {
              create: jest.fn().mockResolvedValue({ id: 'job-1', jobNumber: 'RPR-000002' }),
            },
          }),
      );

      prisma.repairJob.findUnique.mockResolvedValue({
        id: 'job-1',
        jobNumber: 'RPR-000002',
        status: 'INTAKE_RECEIVED',
        customer: { id: 'cust-1', name: 'Alice' },
        branch: { id: 'b-1', name: 'Main' },
        technician: null,
        parts: [],
        invoices: [],
      });

      const result = await service.create(
        {
          customerId: 'cust-1',
          branchId: 'b-1',
          deviceBrand: 'Samsung',
          deviceModel: 'Galaxy S24',
          reportedFault: 'Screen cracked',
        } as never,
        actor,
      );

      expect(result.jobNumber).toBe('RPR-000002');
      expect(result.status).toBe('INTAKE_RECEIVED');
    });
  });

  describe('recordDiagnosis', () => {
    it('rejects if job is not in INTAKE_RECEIVED or AWAITING_DIAGNOSIS', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'IN_REPAIR' }),
      );
      await expect(
        service.recordDiagnosis(
          'job-1',
          { diagnosisNotes: 'Cracked screen', labourCharge: '45.00' } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('records diagnosis and advances to AWAITING_CUSTOMER_APPROVAL', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'AWAITING_DIAGNOSIS' }),
      );
      prisma.repairJob.update.mockResolvedValue({
        ...makeJob({ status: 'AWAITING_CUSTOMER_APPROVAL' }),
        diagnosisNotes: 'Cracked screen',
        labourCharge: { toString: () => '45.00' },
      });

      const result = await service.recordDiagnosis(
        'job-1',
        { diagnosisNotes: 'Cracked screen', labourCharge: '45.00' } as never,
        actor,
      );

      expect(result.status).toBe('AWAITING_CUSTOMER_APPROVAL');
    });
  });

  describe('updateStatus', () => {
    it('enforces valid state transitions', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'INTAKE_RECEIVED' }),
      );
      await expect(
        service.updateStatus(
          'job-1',
          { status: 'COLLECTED' } as never, // invalid jump
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows valid INTAKE_RECEIVED → AWAITING_DIAGNOSIS transition', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'INTAKE_RECEIVED' }),
      );
      prisma.repairJob.update.mockResolvedValue(
        makeJob({ status: 'AWAITING_DIAGNOSIS' }),
      );

      const result = await service.updateStatus(
        'job-1',
        { status: 'AWAITING_DIAGNOSIS' } as never,
        actor,
      );
      expect(result.status).toBe('AWAITING_DIAGNOSIS');
    });
  });

  describe('createInvoice', () => {
    it('rejects if job is not READY_FOR_COLLECTION', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'IN_REPAIR', invoices: [] }),
      );
      await expect(
        service.createInvoice('job-1', {} as never, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects if an active invoice already exists', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({
          status: 'READY_FOR_COLLECTION',
          parts: [],
          invoices: [{ id: 'inv-1', status: 'ISSUED', invoiceNumber: 'RPI-000001' }],
        }),
      );
      await expect(
        service.createInvoice('job-1', {} as never, actor),
      ).rejects.toThrow(ConflictException);
    });

    it('generates invoice with parts + labour total', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({
          status: 'READY_FOR_COLLECTION',
          labourCharge: { toString: () => '45.00' },
          parts: [
            {
              movementType: 'CONSUMPTION',
              quantity: { toString: () => '1' },
              unitCostSnapshot: { toString: () => '85.00' },
            },
          ],
          invoices: [],
        }),
      );

      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            $queryRaw: jest.fn().mockResolvedValue([{ id: 'sq-1', value: '1' }]),
            $executeRaw: jest.fn(),
            repairInvoice: {
              create: jest.fn().mockResolvedValue({
                id: 'inv-1',
                invoiceNumber: 'RPI-000002',
                partsTotal: '85.0000',
                labourCharge: '45.0000',
                total: '130.0000',
              }),
            },
          }),
      );

      const result = await service.createInvoice('job-1', {} as never, actor);
      expect(result.invoiceNumber).toBe('RPI-000002');
      expect(String(result.total)).toBe('130.0000');
    });
  });

  describe('closeJob', () => {
    it('requires job to be READY_FOR_COLLECTION', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({ status: 'IN_REPAIR', invoices: [] }),
      );
      await expect(
        service.closeJob('job-1', {} as never, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('requires all invoices to be paid', async () => {
      prisma.repairJob.findUnique.mockResolvedValue(
        makeJob({
          status: 'READY_FOR_COLLECTION',
          invoices: [{ id: 'inv-1', status: 'ISSUED', invoiceNumber: 'RPI-000001' }],
        }),
      );
      await expect(
        service.closeJob('job-1', {} as never, actor),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('recordPayment', () => {
    it('prevents overpayment', async () => {
      prisma.repairInvoice.findUnique.mockResolvedValue({
        id: 'inv-1',
        repairJobId: 'job-1',
        status: 'PARTIALLY_PAID',
        total: { toString: () => '130.00' },
        paidAmount: { toString: () => '100.00' },
      });

      await expect(
        service.recordPayment(
          'job-1',
          'inv-1',
          { method: 'CASH', amount: '50.00' } as never, // 50 > outstanding 30
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
