# EIMS — Application Component Diagram
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Frontend Component Architecture

```
src/
├── main.tsx                    # App entry point
├── App.tsx                     # Router setup, auth provider
│
├── routes/                     # Route definitions with lazy loading
│   ├── index.tsx               # Route tree
│   └── guards/
│       ├── AuthGuard.tsx       # Redirect to login if not authenticated
│       └── RoleGuard.tsx       # 403 if role lacks permission
│
├── layouts/
│   ├── AppLayout.tsx           # Sidebar + header + main area
│   ├── POSLayout.tsx           # Full-screen two-panel POS layout
│   └── AuthLayout.tsx          # Centered card for login/reset
│
├── components/                 # Shared reusable UI components
│   ├── ui/
│   │   ├── Button.tsx
│   │   ├── Badge.tsx
│   │   ├── Input.tsx
│   │   ├── Select.tsx
│   │   ├── Modal.tsx
│   │   ├── ConfirmDialog.tsx
│   │   ├── DataTable.tsx       # Sortable, filterable, paginated
│   │   ├── Pagination.tsx
│   │   ├── SearchBar.tsx
│   │   ├── FilterBar.tsx
│   │   ├── Skeleton.tsx
│   │   ├── EmptyState.tsx
│   │   └── ErrorState.tsx
│   ├── forms/
│   │   ├── FormField.tsx       # Label + input + error wrapper
│   │   ├── MoneyInput.tsx      # Currency-prefixed decimal input
│   │   ├── QuantityInput.tsx   # +/- stepper
│   │   └── BarcodeInput.tsx    # Triggers scan on Enter
│   └── layout/
│       ├── Sidebar.tsx
│       ├── Header.tsx
│       ├── Breadcrumb.tsx
│       └── NotificationBell.tsx
│
├── pages/                      # Feature pages (one per route)
│   ├── auth/
│   │   ├── LoginPage.tsx
│   │   └── ForgotPasswordPage.tsx
│   ├── dashboard/
│   │   └── DashboardPage.tsx
│   ├── pos/
│   │   ├── POSPage.tsx         # Two-panel sale screen
│   │   ├── PaymentPage.tsx
│   │   └── ReceiptPage.tsx
│   ├── wholesale/
│   │   ├── QuotationsPage.tsx
│   │   ├── QuotationDetailPage.tsx
│   │   ├── SalesOrdersPage.tsx
│   │   ├── SalesOrderDetailPage.tsx
│   │   ├── InvoicesPage.tsx
│   │   └── InvoiceDetailPage.tsx
│   ├── repair/
│   │   ├── RepairJobsPage.tsx
│   │   ├── NewJobCardPage.tsx
│   │   └── JobCardDetailPage.tsx
│   ├── inventory/
│   │   ├── StockOverviewPage.tsx
│   │   ├── StockMovementsPage.tsx
│   │   ├── StockCountPage.tsx
│   │   └── AdjustmentPage.tsx
│   ├── purchasing/
│   │   ├── PurchaseOrdersPage.tsx
│   │   ├── PODetailPage.tsx
│   │   └── ReceivingPage.tsx
│   ├── products/
│   │   ├── ProductsPage.tsx
│   │   ├── ProductDetailPage.tsx
│   │   └── PriceListsPage.tsx
│   ├── customers/
│   │   └── CustomersPage.tsx
│   ├── reports/
│   │   ├── StockReportPage.tsx
│   │   ├── SalesReportPage.tsx
│   │   └── AuditLogPage.tsx
│   └── admin/
│       ├── UsersPage.tsx
│       └── SettingsPage.tsx
│
├── hooks/                      # Custom React hooks
│   ├── useAuth.ts              # Current user, roles, permissions
│   ├── usePermission.ts        # hasPermission(action, resource)
│   ├── useBranchScope.ts       # Current working branch
│   ├── useProducts.ts          # Product search with debounce
│   └── useStockBalance.ts      # Real-time available-to-sell
│
├── services/                   # API client layer
│   ├── api.ts                  # Axios instance, interceptors, refresh
│   ├── auth.service.ts
│   ├── products.service.ts
│   ├── inventory.service.ts
│   ├── sales.service.ts
│   ├── wholesale.service.ts
│   ├── repair.service.ts
│   ├── purchasing.service.ts
│   └── reports.service.ts
│
├── store/                      # Global state (Zustand or React Context)
│   ├── auth.store.ts           # User, tokens, roles
│   ├── branch.store.ts         # Active branch/warehouse
│   └── cart.store.ts           # POS cart state
│
└── types/                      # TypeScript interfaces from API contracts
    ├── auth.types.ts
    ├── product.types.ts
    ├── inventory.types.ts
    ├── sale.types.ts
    ├── wholesale.types.ts
    ├── repair.types.ts
    └── common.types.ts
```

---

## 2. Backend Module Architecture

```
src/
├── main.ts                     # Bootstrap; env validation; Swagger setup
├── app.module.ts               # Root module; imports all feature modules
│
├── config/
│   ├── app.config.ts           # Port, CORS origins, environment
│   ├── jwt.config.ts           # Token secrets, expiry
│   └── database.config.ts      # Prisma connection
│
├── common/
│   ├── guards/
│   │   ├── jwt-auth.guard.ts
│   │   ├── rbac.guard.ts       # @RequirePermission decorator
│   │   └── branch-scope.guard.ts
│   ├── decorators/
│   │   ├── current-user.decorator.ts
│   │   ├── require-permission.decorator.ts
│   │   └── public.decorator.ts
│   ├── interceptors/
│   │   ├── logging.interceptor.ts
│   │   └── transform.interceptor.ts  # Wraps responses in {success, data, meta}
│   ├── filters/
│   │   └── http-exception.filter.ts  # Structured error responses
│   ├── pipes/
│   │   └── validation.pipe.ts
│   └── types/
│       ├── paginated-result.ts
│       └── api-response.ts
│
├── prisma/
│   └── prisma.service.ts       # Prisma client singleton
│
├── audit/
│   ├── audit.service.ts        # writeAuditLog(actor, action, entity, before, after)
│   └── audit.module.ts
│
├── modules/
│   ├── auth/                   # Login, refresh, logout, password reset
│   ├── users/                  # CRUD users, assign roles
│   ├── roles/                  # Role and permission management
│   ├── branches/               # Branch and warehouse management
│   ├── products/               # Product, variant, barcode, category, brand
│   ├── price-lists/            # Retail/wholesale price list management
│   ├── suppliers/              # Supplier CRUD, payables
│   ├── customers/              # Customer CRUD, credit accounts
│   ├── inventory/              # Stock balances, movements, adjustments, counts
│   ├── purchasing/             # PO, receiving, supplier returns
│   ├── sales/                  # Retail POS: sale, void, return
│   ├── wholesale/              # Quotation, sales order, invoice, payment, credit note
│   ├── repair/                 # Job card, diagnosis, parts, invoice, job status
│   ├── payments/               # Payment recording across all operations
│   ├── reports/                # All report queries
│   └── settings/               # System configuration
```

---

## 3. Module Internal Structure (Pattern)

Each feature module follows the same internal pattern:

```
modules/sales/
├── sales.module.ts
├── sales.controller.ts         # HTTP handlers only; no business logic
├── sales.service.ts            # Business logic, validations, DB calls
├── dto/
│   ├── create-sale.dto.ts      # Request body shape + class-validator rules
│   ├── sale-item.dto.ts
│   └── sale-response.dto.ts    # Response shape
└── types/
    └── sale.types.ts
```

**Rules:**
- Controllers are thin — they receive, validate, delegate, and return.
- All business logic is in services.
- Services call `prisma.$transaction()` for multi-table operations.
- Services call `audit.service.writeAuditLog()` after every mutating operation.
- Services call `inventory.service` for all stock movements — never write to `stock_movements` directly from other services.

---

## 4. API Response Envelope

All endpoints return this envelope (except 204 No Content):

```typescript
// Success
{
  "success": true,
  "message": "Products retrieved successfully",
  "data": [ ... ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 148,
    "totalPages": 8
  }
}

// Error
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      { "field": "sku", "message": "SKU is required" },
      { "field": "categoryId", "message": "Category not found" }
    ]
  },
  "timestamp": "2026-12-16T14:32:08.000Z",
  "path": "/api/v1/products",
  "requestId": "a1b2c3d4"
}
```

---

## 5. Data Flow — Retail Sale (End to End)

```
Browser (Cashier)
  │
  POST /api/v1/sales
  │  body: { customerId, items:[{variantId, qty, unitPrice, discount}], payments:[...] }
  │
NestJS Controller (sales.controller.ts)
  │  @Post() @UseGuards(JwtAuthGuard, RbacGuard) @RequirePermission('sales:create')
  │  Validates DTO via ValidationPipe
  │
SalesService.createSale()
  │
  ├─ Check each item: inventory.service.checkAvailability(variantId, warehouseId, qty)
  │      └─ SELECT on stock_balances FOR UPDATE  ← row-level lock
  │
  ├─ prisma.$transaction(async (tx) => {
  │     1. INSERT sale record
  │     2. INSERT sale_items (snapshot: productName, sku, unitPrice, discount, tax, total)
  │     3. INSERT payment records
  │     4. INSERT stock_movement (type=RETAIL_SALE, qty=-N, warehouseId, saleId, actorId)
  │     5. UPDATE stock_balances (decrement on_hand_qty)
  │  })
  │
  ├─ audit.service.writeAuditLog(userId, 'SALE_CREATED', 'sale', null, saleRecord)
  │
  └─ Return: { success: true, data: { saleId, receiptNumber, ... } }
```

This same transactional pattern applies to wholesale dispatch, repair parts consumption, PO receiving, and stock adjustments.
