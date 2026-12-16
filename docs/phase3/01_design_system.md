# EIMS — Design System
**Version:** 1.0  
**Phase:** 3 — UX and Interface Design  
**Status:** Presented for Customer Review  
**Last Updated:** 2025-07

---

## 1. Design Principles

| Principle | What it means in practice |
|-----------|--------------------------|
| **Clarity over cleverness** | Every label, button, and state is plainly named. No icons without labels for primary actions. |
| **Operational speed** | A cashier completing a sale should need the fewest possible clicks. POS is keyboard-and-scanner friendly. |
| **Role awareness** | Users see only what their role permits. Restricted features are hidden, not disabled and grayed out. |
| **Honest states** | Every page shows real data, loading states, empty states, and errors. No blank pages, no fake numbers. |
| **Consistency** | The same action looks and behaves the same way everywhere. Tables, forms, dialogs, and buttons follow one pattern. |
| **Accessibility** | WCAG 2.2 AA target. Keyboard navigable. Sufficient contrast. No color-only meaning. |

---

## 2. Color Palette

### 2.1 Brand and Primary Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `primary-600` | `#2563EB` | Primary buttons, active nav, links |
| `primary-700` | `#1D4ED8` | Hover state for primary buttons |
| `primary-100` | `#DBEAFE` | Light backgrounds, selected rows |
| `primary-50` | `#EFF6FF` | Subtle highlight backgrounds |

### 2.2 Semantic / Status Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `success-600` | `#16A34A` | Success messages, in-stock badge, paid status |
| `success-100` | `#DCFCE7` | Success backgrounds |
| `warning-600` | `#D97706` | Low stock, pending approval, awaiting payment |
| `warning-100` | `#FEF3C7` | Warning backgrounds |
| `danger-600` | `#DC2626` | Errors, out of stock, overdue, destructive actions |
| `danger-100` | `#FEE2E2` | Error backgrounds |
| `info-600` | `#0891B2` | Informational states, in-transit, in-repair |
| `info-100` | `#CFFAFE` | Info backgrounds |

### 2.3 Neutral / UI Colors

| Token | Hex | Usage |
|-------|-----|-------|
| `gray-900` | `#111827` | Primary text |
| `gray-700` | `#374151` | Secondary text, table headings |
| `gray-500` | `#6B7280` | Placeholder text, muted labels |
| `gray-300` | `#D1D5DB` | Borders, dividers |
| `gray-100` | `#F3F4F6` | Table row alternates, input backgrounds |
| `gray-50` | `#F9FAFB` | Page background |
| `white` | `#FFFFFF` | Card backgrounds, modal backgrounds |

### 2.4 Dark Theme Tokens (If Approved)

| Light Token | Dark Equivalent |
|-------------|----------------|
| `gray-50` page bg | `#0F172A` |
| `white` card bg | `#1E293B` |
| `gray-900` text | `#F1F5F9` |
| `gray-300` borders | `#334155` |

---

## 3. Typography

| Role | Font | Weight | Size |
|------|------|--------|------|
| Page title | Inter | 700 | 24px / 1.5rem |
| Section heading | Inter | 600 | 18px / 1.125rem |
| Card heading | Inter | 600 | 16px / 1rem |
| Body / table cell | Inter | 400 | 14px / 0.875rem |
| Label / caption | Inter | 500 | 12px / 0.75rem |
| Mono (SKU, codes) | JetBrains Mono | 400 | 13px / 0.8125rem |

**Rules:**
- Never use more than two font weights on a single page.
- SKUs, barcodes, job card numbers, and invoice numbers always render in monospace.
- Text over `gray-100` backgrounds must pass 4.5:1 contrast ratio.

---

## 4. Spacing and Layout

| Token | Value | Usage |
|-------|-------|-------|
| `space-1` | 4px | Tight internal padding |
| `space-2` | 8px | Icon-to-label gap, badge padding |
| `space-3` | 12px | Form field internal padding |
| `space-4` | 16px | Card padding, section gap |
| `space-6` | 24px | Page section spacing |
| `space-8` | 32px | Major section breaks |

**Grid:**
- Desktop: 12-column grid, 24px gutters
- Tablet: 8-column, 16px gutters
- Mobile: 4-column, 12px gutters

---

## 5. Component Specifications

### 5.1 Buttons

| Variant | Background | Text | Use for |
|---------|-----------|------|---------|
| Primary | `primary-600` | white | The single most important action on a page |
| Secondary | white | `gray-700` | Alternative or secondary actions |
| Danger | `danger-600` | white | Destructive actions (void, delete, write-off) |
| Ghost | transparent | `primary-600` | Low-priority actions in toolbars |
| Disabled | `gray-100` | `gray-400` | Action not available; must include tooltip explaining why |

**Rules:**
- One primary button per section or modal.
- Danger actions always require a confirmation dialog before proceeding.
- Buttons show a spinner and become disabled during async operations.
- Minimum touch target: 44×44px.

### 5.2 Form Fields

- Label above input, never placeholder-only.
- Required fields marked with a red asterisk `*`.
- Validation errors shown below the field in `danger-600` text.
- Fields retain their value after a recoverable API error.
- Monetary inputs: right-aligned, monospace font, currency symbol prefix.
- Quantity inputs: numeric keyboard on mobile, increment/decrement buttons.

### 5.3 Data Tables

| Element | Behavior |
|---------|---------|
| Column headers | Sortable where relevant; sort icon shows current direction |
| Row hover | `primary-50` background |
| Selected row | `primary-100` background with left border in `primary-600` |
| Pagination | "Showing X–Y of Z results"; page size selector (10/25/50) |
| Empty state | Illustration + plain message + primary action button |
| Loading state | Skeleton rows (3–5), not a spinner covering the whole table |
| Search/filter bar | Above the table, with active filter chips shown |

### 5.4 Badges / Status Chips

| Status | Color Token | Used On |
|--------|------------|---------|
| Active / In Stock / Paid | `success` | Products, invoices |
| Low Stock / Pending / Partial | `warning` | Stock alerts, orders |
| Out of Stock / Overdue / Voided | `danger` | Availability, finance |
| In Transit / In Repair / Draft | `info` | Transfers, jobs |
| Archived / Cancelled / Collected | `gray` | End states |

Badges are always text + background color. Never color alone.

### 5.5 Dialogs and Confirmation Screens

**Confirmation dialogs** are required before:
- Voiding a sale
- Writing off stock
- Archiving a product
- Cancelling a purchase order
- Deleting any record

Format:
- Title: plain statement of what will happen ("Void this sale?")
- Body: one sentence of consequence ("This will reverse the stock movement and cannot be undone.")
- Actions: `[Cancel]` (secondary) + `[Confirm Void]` (danger)

Dialogs are centered modals with a backdrop. They are keyboard accessible (Escape to cancel, Enter to confirm primary action after focus).

### 5.6 Loading, Empty, and Error States

Every data-driven page must implement all three:

| State | Behavior |
|-------|---------|
| Loading | Skeleton UI matching the layout of the loaded state |
| Empty | Friendly message, context-specific illustration, one suggested action |
| Error | Plain error message, retry button, link to support if persistent |
| Permission denied | "You don't have access to this page" with a link back |
| No results (search) | "No results for '[query]'" with a clear-search link |

---

## 6. Navigation Structure

### 6.1 Global Layout

```
┌─────────────────────────────────────────────────────────────┐
│  HEADER: Logo | Branch selector | Search | Notifs | User    │
├──────────┬──────────────────────────────────────────────────┤
│          │                                                  │
│ SIDEBAR  │            MAIN CONTENT AREA                    │
│ (240px)  │                                                  │
│          │  Breadcrumb                                      │
│  Nav     │  Page Title              [Primary Action]       │
│  groups  │  ─────────────────────────────────────────────  │
│  with    │  Content (table / form / POS / dashboard)       │
│  icons   │                                                  │
│          │                                                  │
└──────────┴──────────────────────────────────────────────────┘
```

On tablet: sidebar collapses to icon-only rail (48px wide).  
On mobile: sidebar becomes a bottom sheet triggered by a hamburger menu.

### 6.2 Sidebar Navigation Groups

Navigation items shown depend on the user's role. Items not permitted by the role are not rendered.

```
EIMS
─────────────────────────
  Dashboard

OPERATIONS
  🛒  Retail POS
  📦  Wholesale
  🔧  Repair & Service

INVENTORY
  📊  Stock Overview
  📋  Stock Counts
  ↔   Transfers          (shown only if multi-warehouse)

PURCHASING
  🛍  Purchase Orders
  🚚  Receiving
  🏭  Suppliers

CUSTOMERS & SALES
  👤  Customers
  🧾  Invoices & Receipts
  ↩   Returns

CATALOG
  📱  Products
  🏷  Categories & Brands
  💰  Price Lists

FINANCE
  💵  Payments
  📈  Receivables
  📉  Payables

REPORTS
  📊  Stock Reports
  💹  Sales Reports
  🔧  Repair Reports
  📁  Export

ADMINISTRATION
  👥  Users & Roles
  ⚙   Settings
  🔍  Audit Log
─────────────────────────
```

### 6.3 Header Bar

```
[≡ Logo EIMS]  [Branch: Main Branch ▼]     [🔍 Search…]    [🔔 3]  [👤 John M. ▼]
```

- **Branch selector**: visible to users with multi-branch access; sets the working context.
- **Global search**: searches products (by name/SKU/barcode), customers, invoices, and job cards.
- **Notification bell**: shows count of unread alerts (low stock, pending approvals, jobs ready).
- **User menu**: Profile | Change password | Switch role (if multi-role) | Sign out.

---

## 7. Responsive Breakpoints

| Name | Min Width | Layout |
|------|----------|--------|
| Mobile | 0px | Stack layout; bottom nav; full-width cards |
| Tablet | 768px | Icon sidebar; 2-column cards |
| Desktop | 1280px | Full sidebar; multi-column layout |
| Wide | 1536px | Wider content area; more table columns visible |

**POS is desktop/tablet only** — a keyboard-entry interface on mobile is impractical for cashier workflows.

---

## 8. Accessibility Standards

- All interactive elements are reachable by keyboard (Tab / Shift+Tab / Enter / Escape).
- Focus rings are visible at all times (2px `primary-600` outline).
- Screen reader labels (aria-label) on icon-only buttons.
- Status colors are supplemented by text labels (never color alone).
- Form errors are announced to screen readers via `aria-live`.
- Minimum text contrast ratio: 4.5:1 for body, 3:1 for large text.
- Tables use `<th scope>` for column and row headers.

---

*This design system is the foundation for all Phase 3 screen designs. All component patterns defined here apply uniformly across every workflow.*
