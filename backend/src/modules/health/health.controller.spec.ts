import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController (M10)', () => {
  it('returns ok status when PostgreSQL responds to SELECT 1', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValueOnce([{ '?column?': 1 }]) };
    const controller = new HealthController(prisma as never);

    const res = await controller.check();
    expect(res.status).toBe('ok');
    expect(res.database).toBe('up');
    expect(typeof res.timestamp).toBe('string');
  });

  it('throws ServiceUnavailableException when PostgreSQL is unreachable', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValueOnce(new Error('P1001')) };
    const controller = new HealthController(prisma as never);

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
