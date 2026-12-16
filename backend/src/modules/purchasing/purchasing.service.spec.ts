/**
 * Phase 9 — Purchasing service tests
 * The purchasing service is currently a stub — tests document this gap
 * and validate that the stub returns a safe, explicit response.
 */
import { Test } from '@nestjs/testing';
import { PurchasingService } from './purchasing.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('PurchasingService — stub verification', () => {
  let service: PurchasingService;

  beforeEach(async () => {
    const ref = await Test.createTestingModule({
      providers: [
        PurchasingService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();
    service = ref.get(PurchasingService);
  });

  it('DEFECT-PUR-001: findAll returns a stub message rather than real data', () => {
    const result = service.findAll() as { message: string };
    // This documents a known gap — purchasing module is not yet implemented.
    // This test must FAIL once the module is implemented and must then be replaced
    // with real functional tests.
    expect(result).toHaveProperty('message');
    expect(result.message).toContain('not yet implemented');
  });
});
