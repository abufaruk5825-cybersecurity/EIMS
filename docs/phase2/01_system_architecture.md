# EIMS — System Architecture
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Architecture Style

**Three-tier web application** with a strict separation between presentation, application logic, and data storage.

- Frontend and backend communicate exclusively via a versioned REST API.
- The database is never accessed directly from the frontend.
- All business logic, authorization, and financial calculations live in the backend.
- The frontend is responsible only for rendering and user interaction.

---

## 2. System Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────────────┐
│                          CLIENT TIER                                      │
│                                                                          │
│   Browser / Desktop                                                      │
│   ┌─────────────────────────────────────────────────────────────────┐   │
│   │  React + TypeScript + Tailwind CSS + React Router               │   │
│   │  React Hook Form · Recharts · Typed API Client                 │   │
│   │                                                                 │   │
│   │  POS Module │ Wholesale Module │ Repair Module │ Inventory      │   │
│   │  Purchasing │ Catalog │ Customers │ Reports │ Admin             │   │
│   └─────────────────────────┬───────────────────────────────────────┘   │
│                             │  HTTPS  REST /api/v1                      │
└─────────────────────────────┼────────────────────────────────────────────┘
                              │
┌─────────────────────────────┼────────────────────────────────────────────┐
│                        APPLICATION TIER                                   │
│                                                                          │
│   ┌──────────────────────────▼──────────────────────────────────────┐   │
│   │  NestJS (Node.js + TypeScript)                                   │   │
│   │                                                                 │   │
│   │  ┌─────────────┐  ┌──────────────┐  ┌─────────────────────┐   │   │
│   │  │ Auth Guard  │  │ RBAC Guard   │  │ Branch/Scope Guard  │   │   │
│   │  │ JWT verify  │  │ Permission   │  │ Data isolation      │   │   │
│   │  └─────────────┘  └──────────────┘  └─────────────────────┘   │   │
│   │                                                                 │   │
│   │  ┌──────────────────────────────────────────────────────────┐  │   │
│   │  │                   Feature Modules                         │  │   │
│   │  │  Auth │ Users │ Products │ Inventory │ Purchasing        │  │   │
│   │  │  Sales (Retail) │ Wholesale │ Repair │ Customers         │  │   │
│   │  │  Suppliers │ Payments │ Reports │ Audit │ Settings       │  │   │
│   │  └──────────────────────────────────────────────────────────┘  │   │
│   │                                                                 │   │
│   │  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐   │   │
│   │  │DTO Validation│  │ Interceptors │  │ Exception Filters  │   │   │
│   │  │class-validator│ │ Logging·CORS │  │ Structured Errors  │   │   │
│   │  └──────────────┘  └──────────────┘  └────────────────────┘   │   │
│   │                                                                 │   │
│   │  ┌──────────────────────────────────────────────────────────┐  │   │
│   │  │  Prisma ORM Client  (database access layer)              │  │   │
│   │  └──────────────────────────────────────────────────────────┘  │   │
│   └─────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────┬────────────────────────────────────────────┘
                              │  TCP (internal network)
┌─────────────────────────────┼────────────────────────────────────────────┐
│                          DATA TIER                                        │
│                                                                          │
│   ┌──────────────────────────▼──────────────────────────────────────┐   │
│   │  PostgreSQL 16                                                   │   │
│   │                                                                 │   │
│   │  Schemas: public (all tables)                                   │   │
│   │                                                                 │   │
│   │  Key design features:                                           │   │
│   │  · Row-level locking for concurrent stock operations            │   │
│   │  · Database transactions for atomic commits                     │   │
│   │  · Decimal type for all monetary values                         │   │
│   │  · UTC timestamps throughout                                    │   │
│   │  · Soft-delete where history must be preserved                  │   │
│   │  · Immutable audit log and stock movement ledger                │   │
│   └─────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Deployment Architecture

```
Internet
   │
   ▼
[Reverse Proxy / SSL Termination]  (Nginx or cloud load balancer)
   │  HTTPS :443
   ├──► [Frontend Static Files]  (served by Nginx or CDN)
   │
   └──► [Backend API]  POST /api/v1/*
              │
              ├──► [NestJS Application Server]  :3000
              │         (Docker container)
              │
              └──► [PostgreSQL Database]  :5432
                        (Managed DB service or Docker container)
```

**Environment separation:**

| Environment | Purpose |
|-------------|---------|
| Development | Local developer machines with Docker Compose |
| Staging | Pre-production; mirrors production; used for UAT |
| Production | Live business data; restricted access |

---

## 4. Technology Decisions and Rationale

| Decision | Choice | Reason |
|---------|--------|--------|
| Frontend framework | React + TypeScript | Pre-approved by customer |
| Styling | Tailwind CSS | Pre-approved; utility-first; consistent with design system |
| Routing | React Router v6 | Standard for React SPA; supports nested routes |
| Charts | Recharts | Pre-approved; composable React chart library |
| Forms | React Hook Form | Pre-approved; performant form management |
| Backend framework | NestJS (Node.js) | Pre-approved; modular, TypeScript-native, decorators for RBAC |
| ORM | Prisma | Pre-approved; type-safe; migration management |
| Database | PostgreSQL 16 | Pre-approved; ACID transactions; row-level locking; DECIMAL type |
| Authentication | JWT (access + refresh) | Pre-approved; stateless; scalable |
| API style | REST, versioned at /api/v1 | Pre-approved; well-understood; OpenAPI documentation |
| Containerization | Docker + Docker Compose | Pre-approved; reproducible environments |
| API documentation | Swagger/OpenAPI 3.x | Generated from NestJS decorators |

---

## 5. Cross-Cutting Concerns

| Concern | Implementation |
|---------|---------------|
| Authentication | JWT middleware on all protected routes |
| Authorization | NestJS Guards — RBAC + branch/warehouse scope |
| Validation | class-validator DTOs on every controller input |
| Error handling | Global exception filter; structured JSON error responses |
| Logging | Structured logs (JSON) with correlation IDs; never log credentials |
| Audit trail | Service-layer audit events written to `audit_logs` table |
| Transactions | Prisma `$transaction()` for all multi-table atomic operations |
| Concurrency | `SELECT ... FOR UPDATE` via Prisma raw queries for stock operations |
| Decimal safety | Prisma `Decimal` type maps to PostgreSQL `DECIMAL(19,4)` |
| Timestamps | All stored in UTC; timezone conversion in response layer |
| CORS | Explicit allowlist of approved frontend origins |
| Rate limiting | NestJS throttler guard on auth endpoints |

---

## 6. Non-Functional Architecture Decisions

| NFR | Architecture Decision |
|-----|----------------------|
| POS checkout < 3s | Indexed product lookup; lean sale endpoint; no N+1 queries |
| Concurrent sales integrity | Row-level locking on `stock_balances` during sale commit |
| Historical record immutability | No UPDATE on `stock_movements`, `sale_items`, `invoice_items` |
| Audit immutability | No UPDATE or DELETE on `audit_logs` table; append-only |
| Scalability to multiple branches | Branch/warehouse ID on all scoped entities from day one |
| Report performance | Separate read queries with covering indexes; async export for large ranges |
| Data recovery | Daily automated backups; point-in-time recovery |
