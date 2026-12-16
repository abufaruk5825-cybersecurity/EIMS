import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class WholesaleService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return { message: 'Wholesale module — not yet implemented' };
  }
}
