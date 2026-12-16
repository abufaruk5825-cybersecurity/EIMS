import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class RepairService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return { message: 'Repair module — not yet implemented' };
  }
}
