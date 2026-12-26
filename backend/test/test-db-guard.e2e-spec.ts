import { assertSafeTestDatabaseUrl, createTestPrismaClient, resetTestDatabase } from './helpers/test-db';

describe('M8 Database Safety Guard (Hardened)', () => {
  it('accepts valid localhost postgresql:// and postgres:// _test URLs', () => {
    expect(
      assertSafeTestDatabaseUrl('postgresql://eims_app:pw@localhost:5432/eims_acceptance_test'),
    ).toBe('eims_acceptance_test');
    expect(
      assertSafeTestDatabaseUrl('postgres://eims_app:pw@localhost:5432/eims_ci_test?schema=public'),
    ).toBe('eims_ci_test');
  });

  it('accepts valid IPv4 (127.0.0.1) and IPv6 ([::1]) loopback URLs', () => {
    expect(
      assertSafeTestDatabaseUrl('postgresql://eims_app:pw@127.0.0.1:5432/eims_acceptance_test'),
    ).toBe('eims_acceptance_test');
    expect(
      assertSafeTestDatabaseUrl('postgresql://eims_app:pw@[::1]:5432/eims_acceptance_test'),
    ).toBe('eims_acceptance_test');
  });

  it('rejects remote hosts, non-loopback IP addresses, and query-param host overrides', () => {
    for (const bad of [
      'postgresql://eims_app:pw@db.example.com:5432/eims_acceptance_test',
      'postgresql://eims_app:pw@192.168.1.10:5432/eims_acceptance_test',
      'postgresql://eims_app:pw@10.0.0.5:5432/eims_acceptance_test',
      'postgresql://eims_app:pw@127.0.0.2:5432/eims_acceptance_test',
      'postgresql://eims_app:pw@localhost:5432/eims_acceptance_test?host=remote.db',
      'postgresql://eims_app:pw@localhost:5432/eims_acceptance_test?hostaddr=1.2.3.4',
    ]) {
      expect(() => assertSafeTestDatabaseUrl(bad)).toThrow(/ABORT/i);
    }
  });

  it('rejects non-PostgreSQL protocols', () => {
    for (const bad of [
      'http://localhost:5432/eims_acceptance_test',
      'mysql://localhost:3306/eims_acceptance_test',
      'sqlite://localhost/eims_acceptance_test',
      'mongodb://localhost:27017/eims_acceptance_test',
    ]) {
      expect(() => assertSafeTestDatabaseUrl(bad)).toThrow(/ABORT/i);
    }
  });

  it('rejects dev, prod, and system databases regardless of capitalization', () => {
    for (const db of [
      'eims_dev',
      'EIMS_DEV',
      'Eims_Dev',
      'eims_prod',
      'EIMS_PROD',
      'eims',
      'EIMS',
      'postgres',
      'POSTGRES',
      'template0',
      'TEMPLATE1',
      'production',
      'DEVELOPMENT',
      'eims_staging',
      '_test',
    ]) {
      expect(() =>
        assertSafeTestDatabaseUrl(`postgresql://eims_app:pw@localhost:5432/${db}`),
      ).toThrow(/ABORT/i);
    }
  });

  it('rejects missing, blank, malformed URLs, and multi-segment paths', () => {
    for (const bad of [
      '',
      '   ',
      'not-a-url',
      'postgresql://eims_app:pw@localhost:5432/',
      'postgresql://eims_app:pw@localhost:5432/a/b_test',
    ]) {
      expect(() => assertSafeTestDatabaseUrl(bad)).toThrow(/ABORT/i);
    }
  });

  it('createTestPrismaClient throws before constructing client when URL is unsafe', () => {
    expect(() =>
      createTestPrismaClient('postgresql://eims_app:pw@localhost:5432/eims_dev'),
    ).toThrow(/ABORT/i);
  });

  it('resetTestDatabase refuses TRUNCATE when connected current_database() mismatches validated URL', async () => {
    const execRaw = jest.fn();
    const fakePrisma = {
      $queryRaw: jest.fn().mockResolvedValueOnce([{ db: 'eims_dev' }]),
      $executeRawUnsafe: execRaw,
    };

    await expect(
      resetTestDatabase(
        fakePrisma as never,
        'postgresql://eims_app:pw@localhost:5432/eims_acceptance_test',
      ),
    ).rejects.toThrow(/ABORT/i);
    expect(execRaw).not.toHaveBeenCalled();
  });
});
