import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserPayload } from '../common/types/user-payload.type';

export interface AuditActor {
  id: string;
  email: string;
}

export interface AuditEventInput {
  actor: AuditActor | null;
  action: string;
  entityType: string;
  entityId?: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(event: AuditEventInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: event.actor?.id ?? null,
          actorEmail: event.actor?.email ?? 'system',
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId ?? null,
          beforeData: (event.beforeData ?? undefined) as never,
          afterData: (event.afterData ?? undefined) as never,
          ipAddress: event.ipAddress ?? null,
        },
      });
    } catch (err) {
      // Audit failures must never crash the main operation
      this.logger.error('Audit log write failed', err);
    }
  }
}
