/**
 * Phase 9 — Sequence util and stock delta tests
 * Tests the two most critical transaction helpers:
 * - nextRef fallback when settings row is absent
 * - applyStockDelta correct SQL formation
 */
import { nextRef, applyStockDelta } from './sequence.util';

describe('nextRef', () => {
  it('falls back to a collision-resistant timestamp + random suffix ref when the settings row does not exist', async () => {
    const fakeTx = {
      $queryRaw: jest.fn().mockResolvedValue([]),   // empty → no row found
      $executeRaw: jest.fn(),
    };
    const r1 = await nextRef(fakeTx as never, 'seq_missing', 'TST');
    const r2 = await nextRef(fakeTx as never, 'seq_missing', 'TST');
    expect(r1).toMatch(/^TST-\d+-[0-9a-f]{8}$/);
    expect(r2).toMatch(/^TST-\d+-[0-9a-f]{8}$/);
    expect(r1).not.toBe(r2);
    expect(fakeTx.$executeRaw).not.toHaveBeenCalled();
  });

  it('increments the counter and formats the reference correctly', async () => {
    const fakeTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'row-1', value: '41' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const result = await nextRef(fakeTx as never, 'seq_retail_receipt', 'RET');
    expect(result).toBe('RET-000042');
    expect(fakeTx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('pads the number to the specified length', async () => {
    const fakeTx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'r', value: '999' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const result = await nextRef(fakeTx as never, 'seq_x', 'PO', 8);
    expect(result).toBe('PO-00001000');
  });
});

describe('applyStockDelta', () => {
  it('calls executeRaw for each delta field provided', async () => {
    const fakeTx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    await applyStockDelta(fakeTx as never, 'v-1', 'wh-1', {
      onHandQty: -5,
      reservedQty: 5,
    });
    // 1 INSERT (ensure row) + 1 for onHandQty + 1 for reservedQty = 3
    expect(fakeTx.$executeRaw).toHaveBeenCalledTimes(3);
  });

  it('calls executeRaw only for fields that are provided', async () => {
    const fakeTx = { $executeRaw: jest.fn().mockResolvedValue(1) };
    await applyStockDelta(fakeTx as never, 'v-1', 'wh-1', { damagedQty: 2 });
    // 1 INSERT + 1 for damagedQty = 2
    expect(fakeTx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('includes a generated id in the INSERT INTO stock_balances statement', async () => {
    const fakeTx = { $executeRaw: jest.fn().mockResolvedValue(1) };
    await applyStockDelta(fakeTx as never, 'v-1', 'wh-1', { quarantineQty: 1 });
    const [strings, idArg] = fakeTx.$executeRaw.mock.calls[0];
    expect(strings.join('')).toContain('"id"');
    expect(typeof idArg).toBe('string');
    expect(idArg.length).toBeGreaterThan(10);
    expect(fakeTx.$executeRaw).toHaveBeenCalledTimes(2);
  });
});
