# EIMS — Inventory Ledger Architecture
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Design Principle

The inventory system uses a **double-entry ledger pattern**:

- `stock_movements` is the **immutable truth table** — every stock change ever made is recorded here with its full context.
- `stock_balances` is a **derived summary** — maintained in sync by the application and used for fast availability queries.
- If the two ever disagree, `stock_movements` is correct.

No stock balance is ever edited directly. The only valid way to change stock is to create a movement record and update the corresponding balance row in the same database transaction.

---

## 2. The Two-Table Design

```
stock_movements (append-only ledger)        stock_balances (fast summary)
────────────────────────────────────        ──────────────────────────────
id                                          id
variantId                                   variantId
warehouseId                                 warehouseId ← UNIQUE(variantId, warehouseId)
movementType                                onHandQty
quantity (signed)                           reservedQty
fromState                                   repairResvQty
toState                                     damagedQty
sourceType                                  quarantineQty
sourceId                                    inTransitQty
actorId / actorEmail                        writtenOffQty
reasonCode
createdAt ← immutable
```

**Why two tables?** A query like "what is the current on-hand stock of variant X in warehouse Y?" needs to be answered in milliseconds during POS checkout. Summing thousands of movements on every sale would be slow. The balance table acts as the indexed running total.

---

## 3. Available-to-Sell Calculation

```
available_to_sell = onHandQty - reservedQty - repairResvQty

Where:
  onHandQty      = stock in good condition, not committed
  reservedQty    = committed to confirmed wholesale orders (not yet dispatched)
  repairResvQty  = reserved for active repair jobs (not yet consumed)
```

This means: if 10 units are on hand, 2 are reserved for a wholesale order, and 1 is reserved for a repair job, available-to-sell = 7. The retail POS will see 7 units available.

---

## 4. Atomic Transaction Pattern (Prisma)

Every stock-affecting operation is wrapped in a single `prisma.$transaction()` call. No movement is recorded without the corresponding balance update, and no balance update happens without a movement.

```typescript
async processRetailSale(saleData: CreateSaleDto, actor: UserPayload) {
  return this.prisma.$transaction(async (tx) => {

    // Step 1: Lock the stock balance row to prevent concurrent overselling
    const balance = await tx.$queryRaw`
      SELECT * FROM stock_balances
      WHERE "variantId" = ${variantId}
        AND "warehouseId" = ${warehouseId}
      FOR UPDATE
    `;

    // Step 2: Validate availability (inside the lock)
    const available = balance.onHandQty
                    - balance.reservedQty
                    - balance.repairResvQty;

    if (available < requestedQty) {
      throw new ConflictException('Insufficient stock');
    }

    // Step 3: Create the sale record
    const sale = await tx.sale.create({ data: saleData });

    // Step 4: Create sale items (snapshots)
    await tx.saleItem.createMany({ data: saleItems });

    // Step 5: Create payment record
    await tx.salePayment.createMany({ data: payments });

    // Step 6: Append stock movement (immutable)
    await tx.stockMovement.create({
      data: {
        variantId, warehouseId,
        movementType: 'RETAIL_SALE',
        quantity: -requestedQty,
        fromState: 'ON_HAND',
        toState: 'ON_HAND',
        sourceType: 'SALE',
        sourceId: sale.id,
        actorId: actor.id,
        actorEmail: actor.email,
      }
    });

    // Step 7: Decrement the balance summary
    await tx.stockBalance.update({
      where: { variantId_warehouseId: { variantId, warehouseId } },
      data: { onHandQty: { decrement: requestedQty } }
    });

    return sale;
    // If any step throws, the entire transaction rolls back
  });
}
```

---

## 5. All 17 Movement Types and Their Balance Effects

| Movement Type | onHand | reserved | repairResv | damaged | inTransit | Description |
|--------------|--------|----------|-----------|---------|-----------|-------------|
| OPENING_BALANCE | +N | | | | | Initial stock entry |
| PURCHASE_RECEIPT | +N | | | | | Goods received in good condition |
| RETAIL_SALE | −N | | | | | Retail sale completed |
| WHOLESALE_SALE | | −N | | | | Wholesale order dispatched (reserved → sold) |
| REPAIR_PARTS_CONSUMPTION | | | −N | | | Parts consumed from repair reservation |
| REPAIR_RESERVATION | −N | | +N | | | Parts reserved for a repair job |
| REPAIR_RESERVATION_RELEASE | +N | | −N | | | Reservation cancelled |
| RETAIL_RETURN (resaleable) | +N | | | | | Returned goods in good condition |
| RETAIL_RETURN_DAMAGED | | | | +N | | | Returned goods damaged |
| WHOLESALE_RETURN (resaleable) | +N | | | | | Wholesale return in good condition |
| SUPPLIER_RETURN | −N | | | −N | | | Goods returned to supplier |
| TRANSFER_OUT | −N | | | | +N | | Dispatch from source warehouse |
| TRANSFER_IN | | | | | −N | +N | Receipt at destination warehouse |
| ADJUSTMENT (positive) | +N | | | | | Approved count-up correction |
| ADJUSTMENT (negative) | −N | | | | | Approved count-down correction |
| COUNT_ADJUSTMENT | ±N | | | | | Stock count variance applied |
| WRITE_OFF | −N or | | | −N | | | Stock condemned and removed |
| DAMAGE_RECLASSIFY | +N | | | −N | | | Damaged cleared as resaleable |

---

## 6. Concurrency Control

**The problem:** Two cashiers simultaneously try to sell the last unit of a product. Without locking, both could read "1 available", both proceed, and stock goes to -1.

**The solution:** `SELECT ... FOR UPDATE` acquires a row-level exclusive lock on the `stock_balances` row. The second transaction blocks until the first commits or rolls back, then re-reads the balance.

```
Transaction A                     Transaction B
─────────────────────────────     ─────────────────────────────
BEGIN                              BEGIN
SELECT * FROM stock_balances       (waits — row is locked by A)
WHERE ... FOR UPDATE
→ onHand = 1, available = 1
INSERT sale
INSERT stock_movement (qty=-1)
UPDATE stock_balances (onHand=0)
COMMIT                             ← now B can proceed
                                   SELECT * FROM stock_balances
                                   WHERE ... FOR UPDATE
                                   → onHand = 0, available = 0
                                   → CONFLICT: throw 409
```

This guarantees that the last unit can only be sold once, even under concurrent load.

---

## 7. Repair Parts — Shared Inventory Interaction

```
Repair job created: Parts required = 2 × Samsung S24 Screen

Step 1 — REPAIR_RESERVATION (when job is approved)
  stock_movements: type=REPAIR_RESERVATION, qty=−2 (from onHand perspective)
  stock_balances: onHandQty −2, repairResvQty +2
  → Retail and wholesale now see 2 fewer units available

Step 2 — REPAIR_PARTS_CONSUMPTION (when technician marks parts used)
  stock_movements: type=REPAIR_PARTS_CONSUMPTION, qty=−2
  stock_balances: repairResvQty −2 (the consumption clears the reservation)
  → Parts are now fully consumed

Step 3 — If job is CANCELLED before consumption:
  REPAIR_RESERVATION_RELEASE movement
  stock_balances: onHandQty +2, repairResvQty −2
  → Parts are returned to available-to-sell
```

This ensures retail and wholesale never see parts as available when they are reserved for a repair job.

---

## 8. Reconciliation

The inventory ledger can always be verified:

```sql
-- Verify on-hand balance from ledger matches stock_balances table
SELECT
  sb.variantId,
  sb.warehouseId,
  sb.onHandQty AS recorded_balance,
  SUM(sm.quantity) AS calculated_from_movements
FROM stock_balances sb
JOIN stock_movements sm
  ON sm.variantId = sb.variantId
  AND sm.warehouseId = sb.warehouseId
  AND sm.toState = 'ON_HAND'  -- simplified; full query considers fromState/toState
GROUP BY sb.variantId, sb.warehouseId
HAVING sb.onHandQty != SUM(sm.quantity);
-- Zero rows = perfect reconciliation
```

This query can be run at any time to detect discrepancies. Any result means a code bug, not expected business behavior.
