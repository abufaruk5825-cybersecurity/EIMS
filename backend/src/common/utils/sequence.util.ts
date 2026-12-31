import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { randomUUID } from 'crypto';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

type TxClient = Omit<
  PrismaClient,
  | '$connect'
  | '$disconnect'
  | '$on'
  | '$transaction'
  | '$extends'
>;

/**
 * Thread-safe document reference generation using the `settings` table as an
 * atomic counter.  The row is locked FOR UPDATE inside the calling transaction,
 * incremented, and the new value returned as a formatted reference string.
 *
 * Required `settings` rows (key: initial value):
 *   seq_retail_receipt  : "1"
 *   seq_wholesale_quote : "1"
 *   seq_wholesale_order : "1"
 *   seq_wholesale_inv   : "1"
 *   seq_repair_job      : "1"
 *   seq_repair_inv      : "1"
 *   seq_purchase_order  : "1"
 *
 * When the row does not exist yet (before seed), falls back to a timestamp-based
 * reference so dev builds don't crash.
 */
export async function nextRef(
  tx: TxClient,
  key: string,
  prefix: string,
  padLength = 6,
): Promise<string> {
  // Lock and read current value
  const rows = await tx.$queryRaw<[{ id: string; value: string }]>`
    SELECT id, value FROM settings WHERE key = ${key} FOR UPDATE
  `;

  if (!rows.length) {
    // Fallback: timestamp + random suffix (happens before seed data is loaded)
    return `${prefix}-${Date.now()}-${randomUUID().slice(0, 8)}`;
  }

  const next = parseInt(rows[0].value, 10) + 1;
  await tx.$executeRaw`
    UPDATE settings SET value = ${String(next)} WHERE id = ${rows[0].id}
  `;

  return `${prefix}-${String(next).padStart(padLength, '0')}`;
}

/**
 * Returns the available-to-sell quantity for a variant in a warehouse.
 * Acquires a row-level lock (FOR UPDATE) to prevent concurrent overselling.
 * Returns zero when no balance row exists.
 */
export async function availableToSellForUpdate(
  tx: TxClient,
  variantId: string,
  warehouseId: string,
): Promise<Decimal> {
    const rows = await tx.$queryRaw<
    Array<{
      onHandQty: Decimal;
      reservedQty: Decimal;
      repairResvQty: Decimal;
      onlineResvQty?: Decimal;
    }>
  >`
    SELECT
      "onHandQty"      AS "onHandQty",
      "reservedQty"    AS "reservedQty",
      "repairResvQty"  AS "repairResvQty",
      "onlineResvQty"  AS "onlineResvQty"
    FROM stock_balances
    WHERE "variantId" = ${variantId}
      AND "warehouseId" = ${warehouseId}
    FOR UPDATE
  `;

  if (!rows.length) return new Decimal(0);
  return new Decimal(String(rows[0].onHandQty))
    .minus(String(rows[0].reservedQty))
    .minus(String(rows[0].repairResvQty))
    .minus(String(rows[0].onlineResvQty ?? '0'));
}

/**
 * Upserts a stock_balance row: creates if absent (all zero), then
 * applies increments/decrements to named columns.  Must be called
 * inside a transaction after availableToSellForUpdate has been called
 * (so the row is already locked).
 */
export async function applyStockDelta(
  tx: TxClient,
  variantId: string,
  warehouseId: string,
  deltas: {
    onHandQty?: number;
    reservedQty?: number;
    repairResvQty?: number;
    onlineResvQty?: number;
    damagedQty?: number;
    quarantineQty?: number;
    inTransitQty?: number;
  },
): Promise<void> {
  // Ensure row exists (stock_balances.id has no DB-level default — supply one explicitly)
  const newId = randomUUID();
  await tx.$executeRaw`
    INSERT INTO stock_balances ("id", "variantId", "warehouseId",
      "onHandQty","reservedQty","repairResvQty","onlineResvQty","damagedQty",
      "quarantineQty","inTransitQty","writtenOffQty","updatedAt")
    VALUES (${newId}, ${variantId}, ${warehouseId},
      0, 0, 0, 0, 0, 0, 0, 0, NOW())
    ON CONFLICT ("variantId", "warehouseId") DO NOTHING
  `;

  if (deltas.onHandQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "onHandQty" = "onHandQty" + ${deltas.onHandQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.reservedQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "reservedQty" = "reservedQty" + ${deltas.reservedQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.repairResvQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "repairResvQty" = "repairResvQty" + ${deltas.repairResvQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.onlineResvQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "onlineResvQty" = "onlineResvQty" + ${deltas.onlineResvQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.damagedQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "damagedQty" = "damagedQty" + ${deltas.damagedQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.quarantineQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "quarantineQty" = "quarantineQty" + ${deltas.quarantineQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
  if (deltas.inTransitQty !== undefined) {
    await tx.$executeRaw`
      UPDATE stock_balances
      SET "inTransitQty" = "inTransitQty" + ${deltas.inTransitQty}, "updatedAt" = NOW()
      WHERE "variantId" = ${variantId} AND "warehouseId" = ${warehouseId}
    `;
  }
}
