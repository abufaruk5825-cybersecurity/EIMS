import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';

const ALLOWED_PROTOCOLS = new Set(['postgresql:', 'postgres:']);
const ALLOWED_LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const FORBIDDEN_DBS = new Set([
  'eims_dev',
  'eims_prod',
  'eims',
  'postgres',
  'template0',
  'template1',
  'dev',
  'prod',
  'development',
  'production',
]);

/**
 * Strictly validates DATABASE_URL for destructive disposable test operations.
 * Enforces:
 *  - Non-empty, parseable URL
 *  - Protocol strictly postgresql: or postgres:
 *  - Hostname strictly local loopback (localhost, 127.0.0.1, or ::1)
 *  - No query-string host override (?host=...)
 *  - Database name strictly non-empty, not forbidden (case-insensitive), and ending in _test
 */
export function assertSafeTestDatabaseUrl(url = process.env.DATABASE_URL): string {
  if (!url || !url.trim()) {
    throw new Error(
      'ABORT: DATABASE_URL is not set. Point DATABASE_URL explicitly to a local disposable *_test database (e.g. eims_acceptance_test).',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error('ABORT: DATABASE_URL is not a valid PostgreSQL URL.');
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
    throw new Error(
      `ABORT: Unsupported protocol "${parsed.protocol}". Only postgresql: or postgres: are permitted.`,
    );
  }

  // Block libpq/Prisma query-string host overrides (e.g., ?host=remote.db)
  for (const key of parsed.searchParams.keys()) {
    if (key.toLowerCase() === 'host' || key.toLowerCase() === 'hostaddr') {
      throw new Error(
        `ABORT: Query parameter "${key}" is forbidden in test DATABASE_URL to prevent host override.`,
      );
    }
  }

  const rawHost = parsed.hostname.trim().toLowerCase();
  const normalizedHost = rawHost.startsWith('[') && rawHost.endsWith(']')
    ? rawHost.slice(1, -1)
    : rawHost;

  if (!normalizedHost || !ALLOWED_LOOPBACK_HOSTS.has(normalizedHost)) {
    throw new Error(
      `ABORT: Refusing remote or non-loopback host "${rawHost || '(empty)'}". ` +
        'Only local loopback hosts (localhost, 127.0.0.1, ::1) are permitted for test databases.',
    );
  }

  const pathPart = parsed.pathname.replace(/^\//, '');
  if (!pathPart || pathPart.includes('/')) {
    throw new Error(
      `ABORT: Invalid database path "${parsed.pathname}". Expected a single database name ending in "_test".`,
    );
  }

  let dbName: string;
  try {
    dbName = decodeURIComponent(pathPart).trim();
  } catch {
    throw new Error('ABORT: Database name in DATABASE_URL is not validly URL-encoded.');
  }

  const dbLower = dbName.toLowerCase();
  if (
    !dbName ||
    FORBIDDEN_DBS.has(dbLower) ||
    !dbLower.endsWith('_test') ||
    dbLower === '_test'
  ) {
    throw new Error(
      `ABORT: Refusing to run destructive integration tests against database "${dbName || '(unknown)'}". ` +
        'Only dedicated disposable databases ending in "_test" (e.g. eims_acceptance_test) are permitted.',
    );
  }

  return dbName;
}

/**
 * Creates a PrismaClient bound explicitly to the validated DATABASE_URL
 * (never silently falls back to a different URL loaded from .env).
 */
export function createTestPrismaClient(url = process.env.DATABASE_URL): PrismaClient {
  assertSafeTestDatabaseUrl(url);
  const adapter = new PrismaPg({ connectionString: url!.trim() }, { schema: 'public' });
  return new PrismaClient({ adapter });
}

/**
 * Truncates all non-migration tables in public schema on a verified disposable *_test DB only.
 * Verifies BOTH the URL guard AND PostgreSQL's own current_database() immediately before TRUNCATE.
 */
export async function resetTestDatabase(
  prisma: PrismaClient,
  url = process.env.DATABASE_URL,
): Promise<void> {
  const expectedDb = assertSafeTestDatabaseUrl(url);

  // Defense-in-depth: verify the live connected database matches the validated URL
  const identity = await prisma.$queryRaw<Array<{ db: string }>>`
    SELECT current_database() AS db
  `;
  const actualDb = (identity[0]?.db ?? '').trim();
  if (
    !actualDb ||
    actualDb.toLowerCase() !== expectedDb.toLowerCase() ||
    FORBIDDEN_DBS.has(actualDb.toLowerCase()) ||
    !actualDb.toLowerCase().endsWith('_test')
  ) {
    throw new Error(
      `ABORT: Connected database "${actualDb || '(unknown)'}" does not match validated disposable test database "${expectedDb}".`,
    );
  }

  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND tablename <> '_prisma_migrations'
  `;
  if (rows.length === 0) {
    throw new Error(
      `ABORT: Database "${actualDb}" has no public tables. Run prisma migrate deploy on ${actualDb} first.`,
    );
  }

  const quoted = rows.map((r) => `"public"."${r.tablename.replace(/"/g, '""')}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
}
