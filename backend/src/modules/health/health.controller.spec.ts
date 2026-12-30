import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController (M10)', () => {
  it('returns ok status with latency and uptime when PostgreSQL responds to SELECT 1', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValueOnce([{ '?column?': 1 }]) };
    const controller = new HealthController(prisma as never);

    const res = await controller.check();
    expect(res.status).toBe('ok');
    expect(res.database).toBe('up');
    expect(typeof res.dbLatencyMs).toBe('number');
    expect(res.dbLatencyMs).toBeGreaterThanOrEqual(0);
    expect(typeof res.uptimeSeconds).toBe('number');
    expect(typeof res.timestamp).toBe('string');
  });

  it('throws ServiceUnavailableException when PostgreSQL is unreachable', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValueOnce(new Error('P1001')) };
    const controller = new HealthController(prisma as never);

    await expect(controller.check()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('returns lightweight liveness payload without querying PostgreSQL', () => {
    const prisma = { $queryRaw: jest.fn() };
    const controller = new HealthController(prisma as never);

    const res = controller.live();
    expect(res.status).toBe('ok');
    expect(typeof res.uptimeSeconds).toBe('number');
    expect(typeof res.memoryRssBytes).toBe('number');
    expect(res.memoryRssBytes).toBeGreaterThan(0);
    expect(typeof res.timestamp).toBe('string');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns ok on /ready when PostgreSQL responds and 503 when it fails', async () => {
    const okPrisma = { $queryRaw: jest.fn().mockResolvedValueOnce([{ '?column?': 1 }]) };
    const okController = new HealthController(okPrisma as never);
    const res = await okController.ready();
    expect(res.status).toBe('ok');
    expect(res.database).toBe('up');
    expect(typeof res.dbLatencyMs).toBe('number');

    const failPrisma = { $queryRaw: jest.fn().mockRejectedValueOnce(new Error('P1001')) };
    const failController = new HealthController(failPrisma as never);
    await expect(failController.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
