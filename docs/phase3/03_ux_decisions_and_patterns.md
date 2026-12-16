# EIMS — UX Decisions and Interaction Patterns
**Version:** 1.0  
**Phase:** 3 — UX and Interface Design  
**Last Updated:** 2025-07

---

## 1. Workflow-Specific UX Decisions

### 1.1 Retail POS

| Decision | Chosen Approach | Reason |
|---------|----------------|--------|
| Layout | Two-panel: product search left, cart right | Mirrors physical POS workflow; both panels always visible |
| Product lookup | Live search + barcode scan button | Covers both typed and scanned input |
| Sold-out products | Shown but grayed out with "Out of stock" label | Prevents confusion; cashier sees why they can't add it |
| Discount entry | Inline on cart item with threshold enforcement | Cashier can apply; blocked above threshold |
| Payment confirmation | Full-width "Complete Sale" button at bottom of cart | Single unmistakable action to complete the transaction |
| Walk-in customer | Default; no step needed | Reduces friction for the most common case |
| Receipt | Shown immediately after completion on-screen; print/download optional | Completes the loop without forcing a print step |

### 1.2 Wholesale

| Decision | Chosen Approach | Reason |
|---------|----------------|--------|
| Entry point | Quotation → Sales Order → Invoice pipeline | Matches B2B sales process |
| Tabs | Quotations / Orders / Invoices / Returns on one page | Context stays in wholesale; no navigation away |
| Convert to order | Prominent "Convert →" button on each quotation row | Most important next action surfaces immediately |
| Stock reservation | Shown at order level, not quotation | Reflects business rule: reservation on confirmed order |
| Credit limit | Warning shown inline when creating order if near limit | Prevents rep submitting an order that will be blocked |

### 1.3 Repair

| Decision | Chosen Approach | Reason |
|---------|----------------|--------|
| Job card layout | Left: device details + parts. Right: timeline + actions | Timeline is always visible; actors see where the job is at a glance |
| Status progression | Visual timeline with completed/active/pending states | Technician and service desk can see the full journey |
| Parts entry | Search from product catalog (not free-text) | Ensures inventory deduction is linked to real products |
| Condition checklist | Structured fields (not a text box) | Protects business; prevents disputes about pre-existing damage |
| Actions panel | Context-aware buttons (only valid next actions shown) | Prevents invalid status transitions |

### 1.4 Inventory / Stock

| Decision | Chosen Approach | Reason |
|---------|----------------|--------|
| Stock display | On-Hand / Reserved / Available three columns | Cashier and manager need to see the breakdown |
| Stock bar | Visual bar in table | Instant low-stock visual without reading numbers |
| Adjustments | Separate flow with reason code required | Enforces traceability; can't accidentally adjust |
| Stock count | Wizard: start count → enter quantities → review variances → approve | Prevents partial counts being applied |

---

## 2. Forms and Validation Patterns

### 2.1 Standard Form Layout

```
┌─────────────────────────────────────────┐
│ Label *                                 │
│ ┌─────────────────────────────────────┐ │
│ │ Input field                         │ │
│ └─────────────────────────────────────┘ │
│ ● Error: This field is required         │
└─────────────────────────────────────────┘
```

- Labels always above, never inside the field (placeholder supplements label, never replaces it).
- Required fields: red asterisk on the label.
- Validation fires on blur (leaving the field), not on every keystroke.
- On submit with errors: scroll to first error; focus the field; show error count in a summary at top.
- Fields retain entered values after a recoverable API error (network timeout, 422).

### 2.2 Monetary Input Fields

```
[ $  |  349.00    ]
```
- Currency symbol prefix (from system settings).
- Right-aligned value.
- Monospace font.
- Numeric keyboard on mobile.
- Two decimal places enforced.

### 2.3 Quantity Inputs

```
[ − ]  [ 2 ]  [ + ]
```
- Minimum of 1 for sale lines (cannot go below 1; remove button to delete).
- Maximum enforced at available stock (cannot exceed available-to-sell).

---

## 3. Dialog and Confirmation Patterns

### 3.1 Destructive Action Confirmation

Used for: Void sale, Archive product, Write-off stock, Cancel purchase order, Cancel repair job.

```
┌─────────────────────────────────────────┐
│  ⚠  Void this sale?                     │
│                                         │
│  This will reverse the stock movement   │
│  for 2 items and cannot be undone.      │
│  The original receipt is preserved.     │
│                                         │
│         [Cancel]    [Confirm Void]      │
└─────────────────────────────────────────┘
```

- Title: direct statement of the action.
- Body: one sentence explaining the consequence.
- Cancel is always on the left; destructive confirm on the right.
- Confirm button is red (danger) for irreversible actions.
- Dialog cannot be submitted by pressing Enter — user must click to prevent accidental confirmation.

### 3.2 Manager Authorization Dialog

Used for: Above-threshold discount, Price override.

```
┌─────────────────────────────────────────┐
│  🔑 Manager Authorization Required      │
│                                         │
│  Discount of 15% exceeds the 10%        │
│  limit for cashiers.                    │
│                                         │
│  Manager PIN: [ _____ ]                 │
│                                         │
│  [Cancel]           [Authorize]         │
└─────────────────────────────────────────┘
```

---

## 4. Empty States

Each empty state has a plain message, an optional simple illustration, and a suggested action.

| Screen | Empty Message | Action |
|--------|--------------|--------|
| Products list | "No products yet. Add your first product to start selling." | + Add Product |
| POS search | "No products match '[query]'. Check the spelling or scan the barcode." | Clear search |
| Quotations list | "No quotations yet. Create a quotation to start a wholesale order." | + New Quotation |
| Repair jobs | "No repair jobs open. Create a job card when a device comes in." | + New Job Card |
| Stock movements | "No movements recorded yet. Movements will appear here as transactions happen." | — |
| Search results | "No results for '[query]'." | Clear filter |

---

## 5. Loading States

- Never show a full-page spinner. Use skeleton loading that matches the content shape.
- Tables: 3 skeleton rows with pulsing gray placeholders.
- Cards: placeholder blocks matching the card content dimensions.
- Buttons: spinner icon replaces the button icon; button disabled; text changes to "Saving…".
- Target: initial data loads in under 1.5 seconds on a standard connection.

---

## 6. Responsive Behavior Summary

| Screen | Desktop (≥1280px) | Tablet (768–1279px) | Mobile (<768px) |
|--------|------------------|--------------------|-----------------| 
| Dashboard | 4-col KPI grid, 2-col bottom | 2-col KPI, stacked bottom | 1-col stack |
| POS | Full two-panel layout | Full two-panel layout | Not recommended; link to desktop |
| Repair job card | 2-col (details + sidebar) | Stacked | Stacked |
| Wholesale | Table with all columns | Table with key columns | Card list view |
| Stock overview | Full table | Scrollable table | Card list view |
| Data tables | All columns | Priority columns | Card list |
| Sidebar | Full 220px | 48px icon rail | Hidden; bottom tab bar |

---

## 7. Screen-by-Screen Acceptance Criteria (UX)

A screen is accepted when:
- [ ] All interactive elements have defined behavior (no dead links or non-functional buttons).
- [ ] Loading, empty, error, and permission-denied states are implemented.
- [ ] Validation is in place on every form field.
- [ ] The page is keyboard navigable.
- [ ] The page works on desktop and tablet without horizontal scroll.
- [ ] Real data from the backend is displayed (no hardcoded values).
- [ ] User can complete the primary task end-to-end without leaving the screen unexpectedly.
