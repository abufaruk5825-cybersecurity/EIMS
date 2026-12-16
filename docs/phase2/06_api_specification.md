# EIMS — API Endpoint Specification
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Base URL:** `/api/v1`  
**Last Updated:** 2025-07

---

## Conventions

| Convention | Detail |
|-----------|--------|
| Versioning | All routes under `/api/v1` |
| Resource names | Plural nouns: `/products`, `/sales`, `/repair-jobs` |
| HTTP methods | GET=read, POST=create, PATCH=update, DELETE=soft-delete |
| Status transitions | Explicit action endpoints: `POST /sales/:id/void` not `PATCH status=VOIDED` |
| Auth | All endpoints require `Authorization: Bearer <access_token>` unless marked `[public]` |
| Pagination | `?page=1&limit=20`; response includes `meta.total`, `meta.totalPages` |
| Filtering | Query params: `?status=COMPLETED&branchId=xxx&from=2026-01-01&to=2026-12-31` |
| Sorting | `?sortBy=createdAt&order=desc` |
| Response | Standard envelope: `{success, message, data, meta}` |
| Errors | Standard envelope: `{success:false, message, error:{code, details[]}, timestamp, path, requestId}` |

---

## Authentication

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| POST | `/auth/login` | Public | Email + password → access token + refresh token |
| POST | `/auth/refresh` | Public | Refresh token → new access token |
| POST | `/auth/logout` | Authenticated | Revoke refresh token |
| POST | `/auth/forgot-password` | Public | Send reset link to email |
| POST | `/auth/reset-password` | Public | Reset with token from email |
| GET | `/auth/me` | Authenticated | Current user profile and roles |
| PATCH | `/auth/change-password` | Authenticated | Change own password |

---

## Users (Admin)

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/users` | `users:read` | List all users (paginated) |
| POST | `/users` | `users:create` | Create new user |
| GET | `/users/:id` | `users:read` | User detail |
| PATCH | `/users/:id` | `users:edit` | Update user (name, phone, branch) |
| POST | `/users/:id/deactivate` | `users:edit` | Deactivate user |
| POST | `/users/:id/activate` | `users:edit` | Reactivate user |
| GET | `/users/:id/roles` | `users:read` | User's current roles |
| POST | `/users/:id/roles` | `users:assign-roles` | Assign role(s) |
| DELETE | `/users/:id/roles/:roleId` | `users:assign-roles` | Remove role |

---

## Roles and Permissions (Admin)

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/roles` | `roles:read` | List all roles |
| POST | `/roles` | `roles:create` | Create custom role |
| PATCH | `/roles/:id` | `roles:edit` | Update role permissions |
| DELETE | `/roles/:id` | `roles:delete` | Delete non-system role |

---

## Branches and Warehouses

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/branches` | Authenticated | List branches (scoped to user) |
| POST | `/branches` | `branches:create` | Create branch |
| PATCH | `/branches/:id` | `branches:edit` | Update branch |
| GET | `/branches/:id/warehouses` | Authenticated | List warehouses in a branch |
| POST | `/branches/:id/warehouses` | `branches:create` | Add warehouse |
| PATCH | `/warehouses/:id` | `branches:edit` | Update warehouse |

---

## Product Catalog

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/products` | `products:read` | List products (paginated, filterable) |
| POST | `/products` | `products:create` | Create product |
| GET | `/products/:id` | `products:read` | Product detail with variants |
| PATCH | `/products/:id` | `products:edit` | Update product |
| POST | `/products/:id/archive` | `products:archive` | Archive product |
| GET | `/products/:id/variants` | `products:read` | List variants |
| POST | `/products/:id/variants` | `products:create` | Add variant |
| PATCH | `/variants/:id` | `products:edit` | Update variant |
| POST | `/variants/:id/barcodes` | `products:edit` | Add barcode |
| DELETE | `/variants/:id/barcodes/:barcode` | `products:edit` | Remove barcode |
| GET | `/products/search` | `products:read` | Search by name, SKU, barcode |
| GET | `/categories` | Authenticated | List categories |
| POST | `/categories` | `products:create` | Create category |
| PATCH | `/categories/:id` | `products:edit` | Update category |
| GET | `/brands` | Authenticated | List brands |
| POST | `/brands` | `products:create` | Create brand |
| PATCH | `/brands/:id` | `products:edit` | Update brand |

---

## Price Lists

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/price-lists` | `products:read` | List price lists |
| POST | `/price-lists` | `price-lists:edit` | Create price list |
| GET | `/price-lists/:id/items` | `products:read` | Items in a price list |
| PUT | `/price-lists/:id/items` | `price-lists:edit` | Bulk update prices |
| PATCH | `/variants/:id/prices` | `price-lists:edit` | Update individual variant price |

---

## Customers

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/customers` | `customers:read` | List customers |
| POST | `/customers` | `customers:create` | Create customer |
| GET | `/customers/:id` | `customers:read` | Customer detail |
| PATCH | `/customers/:id` | `customers:edit` | Update customer |
| POST | `/customers/:id/archive` | `customers:edit` | Deactivate customer |
| GET | `/customers/:id/transactions` | `customers:read` | Full transaction history |
| GET | `/customers/:id/balance` | `customers:read` | Credit account balance |

---

## Suppliers

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/suppliers` | `suppliers:read` | List suppliers |
| POST | `/suppliers` | `suppliers:create` | Create supplier |
| GET | `/suppliers/:id` | `suppliers:read` | Supplier detail |
| PATCH | `/suppliers/:id` | `suppliers:edit` | Update supplier |
| POST | `/suppliers/:id/archive` | `suppliers:edit` | Deactivate supplier |
| GET | `/suppliers/:id/balance` | `suppliers:read` | Outstanding payables |

---

## Inventory

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/inventory` | `inventory:read` | Stock balances (all variants, by warehouse) |
| GET | `/inventory/variant/:variantId` | `inventory:read` | Stock balance for one variant |
| GET | `/inventory/movements` | `inventory:read` | Movement ledger (filterable, paginated) |
| GET | `/inventory/low-stock` | `inventory:read` | Variants below reorder point |
| POST | `/inventory/adjustments` | `inventory:adjust` | Create approved adjustment |
| GET | `/inventory/counts` | `inventory:read` | List stock counts |
| POST | `/inventory/counts` | `inventory:count` | Start a new stock count |
| GET | `/inventory/counts/:id` | `inventory:read` | Count detail with items |
| PATCH | `/inventory/counts/:id/items` | `inventory:count` | Update counted quantities |
| POST | `/inventory/counts/:id/submit` | `inventory:count` | Submit for approval |
| POST | `/inventory/counts/:id/approve` | `inventory:approve` | Approve; posts COUNT_ADJUSTMENT movements |
| POST | `/inventory/counts/:id/reject` | `inventory:approve` | Reject count |
| GET | `/inventory/transfers` | `inventory:read` | List transfers |
| POST | `/inventory/transfers` | `inventory:transfer` | Create transfer request |
| POST | `/inventory/transfers/:id/dispatch` | `inventory:transfer` | Mark dispatched |
| POST | `/inventory/transfers/:id/receive` | `inventory:transfer` | Confirm receipt |

---

## Purchasing

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/purchase-orders` | `purchasing:read` | List POs |
| POST | `/purchase-orders` | `purchasing:create` | Create PO (Draft) |
| GET | `/purchase-orders/:id` | `purchasing:read` | PO detail |
| PATCH | `/purchase-orders/:id` | `purchasing:edit` | Update draft PO |
| POST | `/purchase-orders/:id/submit` | `purchasing:create` | Submit for approval |
| POST | `/purchase-orders/:id/approve` | `purchasing:approve` | Approve PO |
| POST | `/purchase-orders/:id/reject` | `purchasing:approve` | Reject PO |
| POST | `/purchase-orders/:id/cancel` | `purchasing:edit` | Cancel PO |
| POST | `/purchase-orders/:id/receive` | `purchasing:receive` | Record goods receipt (partial or full) |
| POST | `/supplier-returns` | `purchasing:return` | Create supplier return |
| GET | `/supplier-invoices` | `purchasing:read` | List supplier invoices |
| POST | `/supplier-invoices` | `purchasing:create` | Record supplier invoice |
| POST | `/supplier-invoices/:id/pay` | `finance:pay` | Record payment |

---

## Retail Sales (POS)

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| POST | `/sales` | `sales:create` | Complete a retail sale (atomic) |
| GET | `/sales` | `sales:read` | List sales (branch-scoped) |
| GET | `/sales/:id` | `sales:read` | Sale detail |
| POST | `/sales/:id/void` | `sales:void` | Void sale (manager only) |
| POST | `/returns/retail` | `sales:return` | Process retail return |
| GET | `/returns/retail` | `sales:read` | List retail returns |
| GET | `/returns/retail/:id` | `sales:read` | Return detail |
| GET | `/sales/:id/receipt` | `sales:read` | Receipt PDF / data |

---

## Wholesale

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/quotations` | `wholesale:read` | List quotations |
| POST | `/quotations` | `wholesale:create` | Create quotation |
| GET | `/quotations/:id` | `wholesale:read` | Quotation detail |
| PATCH | `/quotations/:id` | `wholesale:edit` | Update draft quotation |
| POST | `/quotations/:id/send` | `wholesale:edit` | Mark as sent to customer |
| POST | `/quotations/:id/convert` | `wholesale:create` | Convert to sales order |
| GET | `/sales-orders` | `wholesale:read` | List sales orders |
| GET | `/sales-orders/:id` | `wholesale:read` | Sales order detail |
| POST | `/sales-orders/:id/cancel` | `wholesale:edit` | Cancel order |
| POST | `/wholesale-invoices` | `wholesale:invoice` | Create invoice from order (dispatch) |
| GET | `/wholesale-invoices` | `wholesale:read` | List invoices |
| GET | `/wholesale-invoices/:id` | `wholesale:read` | Invoice detail |
| POST | `/wholesale-invoices/:id/pay` | `wholesale:pay` | Record payment |
| POST | `/wholesale-invoices/:id/credit-note` | `wholesale:credit` | Issue credit note |
| GET | `/wholesale-invoices/:id/pdf` | `wholesale:read` | Invoice PDF |
| GET | `/receivables` | `finance:read` | Outstanding receivables by customer |

---

## Repair and Service

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/repair-jobs` | `repair:read` | List repair jobs (branch-scoped) |
| POST | `/repair-jobs` | `repair:create` | Create job card (intake) |
| GET | `/repair-jobs/:id` | `repair:read` | Job card detail |
| PATCH | `/repair-jobs/:id` | `repair:edit` | Update device details, notes |
| POST | `/repair-jobs/:id/assign` | `repair:edit` | Assign technician |
| POST | `/repair-jobs/:id/diagnosis` | `repair:diagnose` | Record diagnosis and estimate |
| POST | `/repair-jobs/:id/approve` | `repair:edit` | Mark customer approved estimate |
| POST | `/repair-jobs/:id/decline` | `repair:edit` | Mark customer declined |
| POST | `/repair-jobs/:id/parts` | `repair:parts` | Reserve or consume parts |
| PATCH | `/repair-jobs/:id/status` | `repair:status` | Update job status |
| POST | `/repair-jobs/:id/invoice` | `repair:invoice` | Generate repair invoice |
| GET | `/repair-jobs/:id/invoice` | `repair:read` | Invoice detail |
| POST | `/repair-jobs/:id/invoice/pay` | `repair:pay` | Record payment |
| POST | `/repair-jobs/:id/close` | `repair:close` | Close job on collection |

---

## Reports

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/reports/stock-on-hand` | `reports:read` | Current stock by warehouse and category |
| GET | `/reports/stock-movements` | `reports:read` | Movement history with filters |
| GET | `/reports/low-stock` | `reports:read` | Products below reorder point |
| GET | `/reports/retail-sales` | `reports:read` | Retail sales by cashier, product, date |
| GET | `/reports/wholesale-sales` | `reports:read` | Wholesale sales by customer, rep |
| GET | `/reports/repair-revenue` | `reports:read` | Repair revenue by technician, date |
| GET | `/reports/receivables` | `reports:finance` | Outstanding wholesale receivables |
| GET | `/reports/payables` | `reports:finance` | Outstanding supplier payables |
| GET | `/reports/purchase-history` | `reports:read` | PO history by supplier, date |
| GET | `/reports/margin` | `reports:finance` | Gross margin estimate (by operation) |
| GET | `/reports/audit-log` | `reports:audit` | Full audit log with filters |
| POST | `/reports/export` | `reports:export` | Queue async CSV/XLSX export |
| GET | `/reports/export/:jobId` | `reports:export` | Check export status / download |

---

## Settings

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/settings` | Authenticated | All settings (sensitive ones masked) |
| PATCH | `/settings` | `settings:edit` | Update one or more settings |
| GET | `/settings/tax-rates` | `settings:read` | List tax rates |
| POST | `/settings/tax-rates` | `settings:edit` | Create tax rate |
| PATCH | `/settings/tax-rates/:id` | `settings:edit` | Update tax rate |

---

## Notifications

| Method | Path | Permission | Description |
|--------|------|-----------|-------------|
| GET | `/notifications` | Authenticated | In-app notifications for current user |
| POST | `/notifications/:id/read` | Authenticated | Mark notification as read |
| POST | `/notifications/read-all` | Authenticated | Mark all as read |
