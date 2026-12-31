import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import {
  CreateRepairJobDto,
  UpdateRepairJobDto,
  RecordDiagnosisDto,
  AssignTechnicianDto,
  CustomerApprovalDto,
  ReservePartsDto,
  ConsumePartsDto,
  UpdateJobStatusDto,
  CreateRepairInvoiceDto,
  RecordRepairPaymentDto,
  CloseJobDto,
} from './dto/repair.dto';
import {
  nextRef,
  availableToSellForUpdate,
  applyStockDelta,
} from '../../common/utils/sequence.util';
import { assertSameCurrency } from '../../common/utils/currency.util';
import { assertBranchAccess, branchIdWhere } from '../../common/utils/branch-scope.util';

/** Valid forward state transitions from each status */
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  INTAKE_RECEIVED: ['AWAITING_DIAGNOSIS', 'CANCELLED'],
  AWAITING_DIAGNOSIS: ['AWAITING_CUSTOMER_APPROVAL', 'IN_REPAIR', 'CANCELLED'],
  AWAITING_CUSTOMER_APPROVAL: ['CUSTOMER_APPROVED', 'CUSTOMER_DECLINED'],
  CUSTOMER_APPROVED: ['PARTS_RESERVED', 'IN_REPAIR'],
  CUSTOMER_DECLINED: ['CANCELLED'],
  PARTS_RESERVED: ['IN_REPAIR', 'CANCELLED'],
  IN_REPAIR: ['QUALITY_CHECK', 'IN_REPAIR'],
  QUALITY_CHECK: ['READY_FOR_COLLECTION', 'IN_REPAIR'],
  READY_FOR_COLLECTION: ['COLLECTED'],
  COLLECTED: [],
  CANCELLED: [],
};

@Injectable()
export class RepairService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Create job card (device intake) ───────────────────────────────────────

  async create(dto: CreateRepairJobDto, actor: UserPayload) {
    assertBranchAccess(actor, dto.branchId, 'branch');
    const [customer, branch] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: dto.customerId } }),
      this.prisma.branch.findUnique({ where: { id: dto.branchId } }),
    ]);

    if (!customer) throw new NotFoundException('Customer not found');
    if (!branch) throw new NotFoundException('Branch not found');

    const job = await this.prisma.$transaction(async (tx) => {
      const jobNumber = await nextRef(tx as never, 'seq_repair_job', 'RPR');

      return tx.repairJob.create({
        data: {
          jobNumber,
          customerId: dto.customerId,
          branchId: dto.branchId,
          createdById: actor.sub,
          status: 'INTAKE_RECEIVED',
          ...(dto.currency ? { currency: dto.currency } : {}),
          deviceBrand: dto.deviceBrand,
          deviceModel: dto.deviceModel,
          deviceSerial: dto.deviceSerial,
          deviceImei: dto.deviceImei,
          deviceColor: dto.deviceColor,
          deviceStorage: dto.deviceStorage,
          reportedFault: dto.reportedFault,
          conditionNotes: (dto.conditionNotes ?? {}) as never,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_JOB_CREATED',
      entityType: 'repairJob',
      entityId: job.id,
      afterData: { jobNumber: job.jobNumber, deviceModel: job.deviceModel },
    });

    return this.findOne(job.id);
  }

  // ── List and find ──────────────────────────────────────────────────────────

  async findAll(
    pagination: PaginationDto,
    branchId?: string,
    technicianId?: string,
    status?: string,
    customerId?: string,
    actor?: UserPayload,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...branchIdWhere(actor, branchId),
      ...(technicianId ? { technicianId } : {}),
      ...(status ? { status: status as never } : {}),
      ...(customerId ? { customerId } : {}),
    };

    const [total, jobs] = await this.prisma.$transaction([
      this.prisma.repairJob.count({ where }),
      this.prisma.repairJob.findMany({
        where,
        orderBy: { intakeAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          jobNumber: true,
          status: true,
          deviceBrand: true,
          deviceModel: true,
          deviceSerial: true,
          labourCharge: true,
          estimatedTotal: true,
          intakeAt: true,
          completedAt: true,
          customer: { select: { id: true, name: true, phone: true } },
          technician: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { parts: true, invoices: true } },
        },
      }),
    ]);

    return { data: jobs, meta: buildMeta(total, page, limit) };
  }

  async findOne(id: string, actor?: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
        branch: { select: { id: true, name: true } },
        technician: { select: { id: true, firstName: true, lastName: true } },
        parts: {
          include: {
            variant: {
              select: {
                sku: true,
                product: { select: { name: true } },
              },
            },
          },
          orderBy: { recordedAt: 'asc' },
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            status: true,
            partsTotal: true,
            labourCharge: true,
            total: true,
            paidAmount: true,
          },
        },
      },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');
    return job;
  }

  // ── Update device details ─────────────────────────────────────────────────

  async update(id: string, dto: UpdateRepairJobDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    if (['COLLECTED', 'CANCELLED'].includes(job.status)) {
      throw new BadRequestException('Closed or cancelled jobs cannot be edited');
    }

    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: {
        deviceBrand: dto.deviceBrand,
        deviceModel: dto.deviceModel,
        deviceSerial: dto.deviceSerial,
        deviceImei: dto.deviceImei,
        reportedFault: dto.reportedFault,
        conditionNotes: (dto.conditionNotes ?? undefined) as never,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_JOB_UPDATED',
      entityType: 'repairJob',
      entityId: id,
      afterData: { jobNumber: job.jobNumber },
    });

    return updated;
  }

  // ── Assign technician ─────────────────────────────────────────────────────

  async assignTechnician(id: string, dto: AssignTechnicianDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    const tech = await this.prisma.user.findUnique({ where: { id: dto.technicianId } });
    if (!tech) throw new NotFoundException('Technician not found');

    await this.prisma.repairJob.update({
      where: { id },
      data: { technicianId: dto.technicianId },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'TECHNICIAN_ASSIGNED',
      entityType: 'repairJob',
      entityId: id,
      afterData: {
        technicianId: dto.technicianId,
        technicianName: `${tech.firstName} ${tech.lastName}`,
      },
    });

    return { id, technicianId: dto.technicianId };
  }

  // ── Record diagnosis ──────────────────────────────────────────────────────

  async recordDiagnosis(id: string, dto: RecordDiagnosisDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    if (!['INTAKE_RECEIVED', 'AWAITING_DIAGNOSIS'].includes(job.status)) {
      throw new BadRequestException(
        `Cannot record diagnosis when job is in status: ${job.status}`,
      );
    }

    const labourCharge = new Decimal(dto.labourCharge);

    const updated = await this.prisma.repairJob.update({
      where: { id },
      data: {
        diagnosisNotes: dto.diagnosisNotes,
        labourCharge: labourCharge.toFixed(4),
        estimatedTotal: labourCharge.toFixed(4), // Will be updated when parts are added
        status: 'AWAITING_CUSTOMER_APPROVAL',
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'DIAGNOSIS_RECORDED',
      entityType: 'repairJob',
      entityId: id,
      afterData: { labourCharge: dto.labourCharge },
    });

    return updated;
  }

  // ── Customer approval ─────────────────────────────────────────────────────

  async recordCustomerApproval(id: string, dto: CustomerApprovalDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    if (job.status !== 'AWAITING_CUSTOMER_APPROVAL') {
      throw new BadRequestException(
        'Job is not awaiting customer approval',
      );
    }

    const newStatus =
      dto.decision === 'APPROVED' ? 'CUSTOMER_APPROVED' : 'CUSTOMER_DECLINED';

    await this.prisma.repairJob.update({
      where: { id },
      data: { status: newStatus as never },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: `CUSTOMER_${dto.decision}`,
      entityType: 'repairJob',
      entityId: id,
      afterData: { decision: dto.decision, notes: dto.notes },
    });

    return { id, status: newStatus };
  }

  // ── Reserve parts ─────────────────────────────────────────────────────────

  async reserveParts(id: string, dto: ReservePartsDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');
    if (actor && !actor.isGlobalScope && dto.warehouseId && this.prisma.warehouse?.findUnique) {
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: dto.warehouseId },
        select: { branchId: true },
      });
      if (!wh) throw new NotFoundException('Warehouse not found');
      assertBranchAccess(actor, wh.branchId, 'warehouse');
    }

    if (!['CUSTOMER_APPROVED', 'PARTS_RESERVED'].includes(job.status)) {
      throw new BadRequestException(
        `Parts can only be reserved when job status is CUSTOMER_APPROVED or PARTS_RESERVED`,
      );
    }

    // Pre-check all variants exist
    const variantIds = [...new Set(dto.parts.map((p) => p.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds }, isActive: true },
      include: { product: { select: { name: true } } },
    });

    if (variants.length !== variantIds.length) {
      const found = new Set(variants.map((v) => v.id));
      const missing = variantIds.filter((id) => !found.has(id));
      throw new NotFoundException(`Variant(s) not found: ${missing.join(', ')}`);
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));
    let partsTotal = new Decimal(0);

    const result = await this.prisma.$transaction(
      async (tx) => {
        const created: Array<{ variantId: string; quantity: string }> = [];

        for (const part of dto.parts) {
          const variant = variantMap.get(part.variantId)!;
          const qty = new Decimal(part.quantity);

          // Lock and check availability
          const available = await availableToSellForUpdate(
            tx as never,
            part.variantId,
            dto.warehouseId,
          );

          if (available.lt(qty)) {
            throw new BadRequestException(
              `Insufficient stock for part ${variant.sku}: available ${available.toFixed(4)}, needed ${qty.toFixed(4)}`,
            );
          }

          const unitCost = new Decimal(String(variant.costPrice));
          partsTotal = partsTotal.plus(qty.times(unitCost));

          // Write reservation record
          await tx.repairJobPart.create({
            data: {
              repairJobId: id,
              variantId: part.variantId,
              movementType: 'RESERVATION',
              quantity: qty.toFixed(4),
              unitCostSnapshot: unitCost.toFixed(4),
              notes: part.notes,
              recordedById: actor.sub,
            },
          });

          // Write stock movement
          await tx.stockMovement.create({
            data: {
              variantId: part.variantId,
              warehouseId: dto.warehouseId,
              movementType: 'REPAIR_RESERVATION',
              quantity: qty.negated().toFixed(4),
              fromState: 'ON_HAND',
              toState: 'RESERVED_FOR_REPAIR',
              sourceType: 'REPAIR',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
            },
          });

          // Reserve stock: increment repairResvQty only (available = onHand - reserved - repairResv)
          await applyStockDelta(tx as never, part.variantId, dto.warehouseId, {
            repairResvQty: qty.toNumber(),
          });

          created.push({ variantId: part.variantId, quantity: qty.toFixed(4) });
        }

        // Update job status and accumulate estimated total (do not overwrite earlier parts)
        const baseEstimate = new Decimal(String(job.estimatedTotal)).gte(
          new Decimal(String(job.labourCharge)),
        )
          ? new Decimal(String(job.estimatedTotal))
          : new Decimal(String(job.labourCharge));
        await tx.repairJob.update({
          where: { id },
          data: {
            status: 'PARTS_RESERVED',
            estimatedTotal: baseEstimate.plus(partsTotal).toFixed(4),
          },
        });

        return created;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PARTS_RESERVED',
      entityType: 'repairJob',
      entityId: id,
      afterData: { partsCount: result.length, warehouseId: dto.warehouseId },
    });

    return { id, reservedParts: result };
  }

  // ── Consume parts ─────────────────────────────────────────────────────────

  async consumeParts(id: string, dto: ConsumePartsDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        parts: true,
      },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');
    if (actor && !actor.isGlobalScope && dto.warehouseId && this.prisma.warehouse?.findUnique) {
      const wh = await this.prisma.warehouse.findUnique({
        where: { id: dto.warehouseId },
        select: { branchId: true },
      });
      if (!wh) throw new NotFoundException('Warehouse not found');
      assertBranchAccess(actor, wh.branchId, 'warehouse');
    }

    if (!['PARTS_RESERVED', 'IN_REPAIR'].includes(job.status)) {
      throw new BadRequestException(
        `Parts can only be consumed when job is in PARTS_RESERVED or IN_REPAIR status`,
      );
    }

    // Build a map of net active reserved quantities per variant (RESERVATION - CONSUMPTION - RELEASE)
    const reservedMap = new Map<string, Decimal>();
    for (const rp of job.parts) {
      const existing = reservedMap.get(rp.variantId) ?? new Decimal(0);
      if (rp.movementType === 'RESERVATION') {
        reservedMap.set(rp.variantId, existing.plus(String(rp.quantity)));
      } else if (
        rp.movementType === 'CONSUMPTION' ||
        rp.movementType === 'RESERVATION_RELEASE'
      ) {
        const next = existing.minus(String(rp.quantity));
        reservedMap.set(rp.variantId, next.isNegative() ? new Decimal(0) : next);
      }
    }

    // Pre-check variant existence
    const variantIds = [...new Set(dto.parts.map((p) => p.variantId))];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: { select: { name: true } } },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    const result = await this.prisma.$transaction(
      async (tx) => {
        const consumed: Array<{ variantId: string; quantity: string }> = [];

        for (const part of dto.parts) {
          const qty = new Decimal(part.quantity);
          const variant = variantMap.get(part.variantId);
          if (!variant) {
            throw new NotFoundException(`Variant ${part.variantId} not found`);
          }

          const reserved = reservedMap.get(part.variantId) ?? new Decimal(0);

          // If consuming beyond the reservation, check available stock too
          if (qty.gt(reserved)) {
            const available = await availableToSellForUpdate(
              tx as never,
              part.variantId,
              dto.warehouseId,
            );
            const extra = qty.minus(reserved);
            if (available.lt(extra)) {
              throw new BadRequestException(
                `Insufficient stock for part ${variant.sku}: reserved ${reserved.toFixed(4)}, extra needed ${extra.toFixed(4)}, available ${available.toFixed(4)}`,
              );
            }
          }

          const unitCost = new Decimal(String(variant.costPrice));
          const partCurrency =
            (variant as { costCurrency?: string | null; priceCurrency?: string | null }).costCurrency ??
            (variant as { priceCurrency?: string | null }).priceCurrency ??
            null;

          // Write consumption record
          const movement = await tx.stockMovement.create({
            data: {
              variantId: part.variantId,
              warehouseId: dto.warehouseId,
              movementType: 'REPAIR_PARTS_CONSUMPTION',
              quantity: qty.negated().toFixed(4),
              fromState: 'RESERVED_FOR_REPAIR',
              toState: 'ON_HAND',
              sourceType: 'REPAIR',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
            },
          });

          await tx.repairJobPart.create({
            data: {
              repairJobId: id,
              variantId: part.variantId,
              movementType: 'CONSUMPTION',
              quantity: qty.toFixed(4),
              unitCostSnapshot: unitCost.toFixed(4),
              ...(partCurrency ? { unitCostCurrency: partCurrency as never } : {}),
              stockMovementId: movement.id,
              notes: part.notes,
              recordedById: actor.sub,
            },
          });

          // Consume stock: always decrement onHandQty by full qty, and clear used repairResvQty
          const fromReservation = Decimal.min(qty, reserved);
          reservedMap.set(part.variantId, reserved.minus(fromReservation));

          await applyStockDelta(tx as never, part.variantId, dto.warehouseId, {
            onHandQty: qty.negated().toNumber(),
            ...(fromReservation.gt(0)
              ? { repairResvQty: fromReservation.negated().toNumber() }
              : {}),
          });

          consumed.push({ variantId: part.variantId, quantity: qty.toFixed(4) });
        }

        // Advance status to IN_REPAIR
        await tx.repairJob.update({
          where: { id },
          data: { status: 'IN_REPAIR' },
        });

        return consumed;
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PARTS_CONSUMED',
      entityType: 'repairJob',
      entityId: id,
      afterData: { partsConsumed: result.length },
    });

    return { id, consumedParts: result };
  }

  // ── Release parts reservation (on job cancellation) ───────────────────────

  private async releaseReservations(
    jobId: string,
    warehouseId: string,
    actor: UserPayload,
  ) {
    const allParts = await this.prisma.repairJobPart.findMany({
      where: { repairJobId: jobId },
    });

    // Net out already-consumed and already-released quantities per variant
    const netByVariant = new Map<string, { qty: Decimal; unitCostSnapshot: unknown }>();
    for (const p of allParts) {
      const entry = netByVariant.get(p.variantId) ?? {
        qty: new Decimal(0),
        unitCostSnapshot: p.unitCostSnapshot,
      };
      if (p.movementType === 'RESERVATION') {
        entry.qty = entry.qty.plus(String(p.quantity));
        entry.unitCostSnapshot = p.unitCostSnapshot;
      } else if (
        p.movementType === 'CONSUMPTION' ||
        p.movementType === 'RESERVATION_RELEASE'
      ) {
        entry.qty = entry.qty.minus(String(p.quantity));
      }
      netByVariant.set(p.variantId, entry);
    }

    for (const [variantId, { qty, unitCostSnapshot }] of netByVariant.entries()) {
      if (qty.lte(0)) continue;

      await this.prisma.stockMovement.create({
        data: {
          variantId,
          warehouseId,
          movementType: 'REPAIR_RESERVATION_RELEASE',
          quantity: qty.toFixed(4), // positive = released back to available
          fromState: 'RESERVED_FOR_REPAIR',
          toState: 'ON_HAND',
          sourceType: 'REPAIR',
          sourceId: jobId,
          actorId: actor.sub,
          actorEmail: actor.email,
          reasonCode: 'JOB_CANCELLED',
        },
      });

      // Release reservation: decrement repairResvQty only (onHand was never decremented)
      await applyStockDelta(this.prisma as never, variantId, warehouseId, {
        repairResvQty: qty.negated().toNumber(),
      });

      await this.prisma.repairJobPart.create({
        data: {
          repairJobId: jobId,
          variantId,
          movementType: 'RESERVATION_RELEASE',
          quantity: qty.toFixed(4),
          unitCostSnapshot: unitCostSnapshot as never,
          notes: 'Released — job cancelled',
          recordedById: actor.sub,
        },
      });
    }
  }

  // ── Update job status ─────────────────────────────────────────────────────

  async updateStatus(id: string, dto: UpdateJobStatusDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: { parts: { where: { movementType: 'RESERVATION' } } },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    const allowed = ALLOWED_TRANSITIONS[job.status] ?? [];

    // Allow direct status transitions from dto
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Cannot transition from ${job.status} to ${dto.status}. Allowed: ${allowed.join(', ')}`,
      );
    }

    // On cancellation — release any active part reservations
    if (dto.status === 'CANCELLED' && job.parts.length > 0) {
      const mv = await this.prisma.stockMovement.findFirst({
        where: { sourceType: 'REPAIR', sourceId: id },
        select: { warehouseId: true },
      });
      if (mv) {
        await this.releaseReservations(id, mv.warehouseId, actor);
      }
    }

    await this.prisma.repairJob.update({
      where: { id },
      data: {
        status: dto.status as never,
        technicianNotes: dto.notes ? dto.notes : undefined,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_STATUS_UPDATED',
      entityType: 'repairJob',
      entityId: id,
      beforeData: { status: job.status },
      afterData: { status: dto.status },
    });

    return { id, status: dto.status };
  }

  // ── Generate repair invoice ───────────────────────────────────────────────

  async createInvoice(id: string, dto: CreateRepairInvoiceDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: { invoices: true, parts: true },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    if (job.status !== 'READY_FOR_COLLECTION') {
      throw new BadRequestException(
        'Invoice can only be generated when the job is READY_FOR_COLLECTION',
      );
    }

    if (job.invoices.some((inv) => inv.status !== 'VOIDED')) {
      throw new ConflictException(
        'An active invoice already exists for this job',
      );
    }

    // Calculate parts total from CONSUMPTION records
    const jobCurrency = (job as { currency?: string | null }).currency ?? null;
    const consumptions = job.parts.filter((p) => p.movementType === 'CONSUMPTION');
    for (const p of consumptions) {
      const partCurrency = (p as { unitCostCurrency?: string | null }).unitCostCurrency ?? null;
      if (jobCurrency && partCurrency && partCurrency !== jobCurrency) {
        throw new BadRequestException(
          `Cannot auto-invoice part ${p.variantId}: part cost is in ${partCurrency} while repair job is billed in ${jobCurrency}. Align currency or bill explicitly before invoicing.`,
        );
      }
    }
    const partsTotal = consumptions.reduce(
      (sum, p) =>
        sum.plus(new Decimal(String(p.unitCostSnapshot)).times(String(p.quantity))),
      new Decimal(0),
    );

    const labourCharge = new Decimal(String(job.labourCharge));
    const taxTotal = new Decimal(dto.taxTotal ?? '0');
    const total = partsTotal.plus(labourCharge).plus(taxTotal);

    const invoice = await this.prisma.$transaction(async (tx) => {
      const invoiceNumber = await nextRef(tx as never, 'seq_repair_inv', 'RPI');

      return tx.repairInvoice.create({
        data: {
          repairJobId: id,
          invoiceNumber,
          ...(jobCurrency ? { currency: jobCurrency as never } : {}),
          status: 'ISSUED',
          partsTotal: partsTotal.toFixed(4),
          labourCharge: labourCharge.toFixed(4),
          taxTotal: taxTotal.toFixed(4),
          total: total.toFixed(4),
          paidAmount: '0.0000',
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_INVOICE_CREATED',
      entityType: 'repairInvoice',
      entityId: invoice.id,
      afterData: { invoiceNumber: invoice.invoiceNumber, total: total.toFixed(4) },
    });

    return invoice;
  }

  // ── Record repair payment ─────────────────────────────────────────────────

  async recordPayment(
    jobId: string,
    invoiceId: string,
    dto: RecordRepairPaymentDto,
    actor: UserPayload,
  ) {
    const invoice = await this.prisma.repairInvoice.findUnique({
      where: { id: invoiceId, repairJobId: jobId },
      include: { repairJob: { select: { branchId: true } } },
    });

    if (!invoice) throw new NotFoundException('Repair invoice not found');
    assertBranchAccess(actor, invoice.repairJob?.branchId, 'repair invoice');

    if (invoice.status === 'PAID') {
      throw new ConflictException('Invoice is already fully paid');
    }

    if (invoice.status === 'VOIDED') {
      throw new BadRequestException('Cannot record payment on a voided invoice');
    }

    const invCurrency = (invoice as { currency?: string | null }).currency ?? null;
    if (invCurrency && dto.currency) {
      assertSameCurrency(invCurrency, dto.currency, 'repair payment');
    }

    const amount = new Decimal(dto.amount);
    const totalInv = new Decimal(String(invoice.total));
    const paidSoFar = new Decimal(String(invoice.paidAmount));
    const outstanding = totalInv.minus(paidSoFar);

    if (amount.gt(outstanding)) {
      throw new BadRequestException(
        `Payment ${amount.toFixed(4)} exceeds outstanding ${outstanding.toFixed(4)}`,
      );
    }

    const newPaid = paidSoFar.plus(amount);
    const newStatus = newPaid.gte(totalInv) ? 'PAID' : 'PARTIALLY_PAID';

    await this.prisma.$transaction([
      this.prisma.repairPayment.create({
        data: {
          invoiceId,
          method: dto.method as never,
          amount: amount.toFixed(4),
          ...(invCurrency ? { currency: invCurrency as never } : {}),
          reference: dto.reference ?? null,
          recordedById: actor.sub,
        },
      }),
      this.prisma.repairInvoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: newPaid.toFixed(4),
          status: newStatus as never,
        },
      }),
    ]);

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_PAYMENT_RECORDED',
      entityType: 'repairInvoice',
      entityId: invoiceId,
      afterData: { amount: dto.amount, newStatus },
    });

    return { invoiceId, paidAmount: newPaid.toFixed(4), status: newStatus };
  }

  // ── Close job (device collected) ──────────────────────────────────────────

  async closeJob(id: string, dto: CloseJobDto, actor: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id },
      include: {
        invoices: { where: { status: { not: 'VOIDED' } } },
      },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    if (job.status !== 'READY_FOR_COLLECTION') {
      throw new BadRequestException(
        `Job must be READY_FOR_COLLECTION to close. Current: ${job.status}`,
      );
    }

    // All active invoices must be paid
    const unpaid = job.invoices.filter((inv) => inv.status !== 'PAID');
    if (unpaid.length > 0) {
      throw new BadRequestException(
        `Job has unpaid invoice(s): ${unpaid.map((i) => i.invoiceNumber).join(', ')}`,
      );
    }

    const warrantyExpiresAt = dto.warrantyExpiresAt
      ? new Date(dto.warrantyExpiresAt)
      : null;

    await this.prisma.repairJob.update({
      where: { id },
      data: {
        status: 'COLLECTED',
        collectedAt: new Date(),
        completedAt: job.completedAt ?? new Date(),
        warrantyExpiresAt,
        technicianNotes: dto.technicianNotes,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'REPAIR_JOB_CLOSED',
      entityType: 'repairJob',
      entityId: id,
      afterData: { jobNumber: job.jobNumber, warrantyExpiresAt },
    });

    return { id, status: 'COLLECTED', collectedAt: new Date() };
  }

  // ── Warranty check ────────────────────────────────────────────────────────

  async checkWarranty(jobId: string, actor?: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        branchId: true,
        jobNumber: true,
        deviceBrand: true,
        deviceModel: true,
        deviceSerial: true,
        status: true,
        warrantyExpiresAt: true,
        collectedAt: true,
      },
    });

    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    const now = new Date();
    const isUnderWarranty =
      job.warrantyExpiresAt !== null && job.warrantyExpiresAt > now;

    return {
      ...job,
      isUnderWarranty,
      warrantyStatus: !job.warrantyExpiresAt
        ? 'NO_WARRANTY'
        : isUnderWarranty
          ? 'ACTIVE'
          : 'EXPIRED',
    };
  }

  // ── List invoices for a job ───────────────────────────────────────────────

  async findJobInvoices(jobId: string, actor?: UserPayload) {
    const job = await this.prisma.repairJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Repair job not found');
    assertBranchAccess(actor, job.branchId, 'repair job');

    return this.prisma.repairInvoice.findMany({
      where: { repairJobId: jobId },
      include: { payments: true },
      orderBy: { issuedAt: 'desc' },
    });
  }
}

