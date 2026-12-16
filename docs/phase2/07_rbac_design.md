# EIMS — Role-Based Access Control (RBAC) Design
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. RBAC Model

The system uses **permission-string RBAC**:

- Each role holds a set of permission strings (e.g., `sales:create`, `inventory:adjust`).
- Guards on every endpoint check whether the authenticated user's combined role permissions include the required string.
- Branch/warehouse scope is enforced as a second check: users can only act on entities belonging to their assigned branches.

```
User ──has many──▶ UserRole ──has──▶ Role ──has many──▶ RolePermission (permission string)
User ──has many──▶ UserBranchAssignment (branchId, warehouseId)
```

---

## 2. Full Permission String Catalog

| Domain | Permission | Description |
|--------|-----------|-------------|
| **Auth** | | |
| | `auth:change-password` | Change own password |
| **Users** | | |
| | `users:read` | View user list and profiles |
| | `users:create` | Create new users |
| | `users:edit` | Edit user details, deactivate/activate |
| | `users:assign-roles` | Assign or remove roles from users |
| **Products** | | |
| | `products:read` | View products, variants, barcodes |
| | `products:read-cost` | View cost prices (sensitive) |
| | `products:create` | Create products, variants, categories, brands |
| | `products:edit` | Edit products and variants |
| | `products:archive` | Archive/deactivate products |
| **Price Lists** | | |
| | `price-lists:read` | View price lists |
| | `price-lists:edit` | Modify retail and wholesale prices |
| **Customers** | | |
| | `customers:read` | View customer list and profiles |
| | `customers:create` | Create customers |
| | `customers:edit` | Edit customer details |
| | `customers:credit` | Set/modify credit limits |
| **Suppliers** | | |
| | `suppliers:read` | View supplier list and details |
| | `suppliers:create` | Create suppliers |
| | `suppliers:edit` | Edit supplier details |
| **Inventory** | | |
| | `inventory:read` | View stock balances and movements |
| | `inventory:adjust` | Create stock adjustments (pending approval) |
| | `inventory:approve` | Approve stock adjustments and counts |
| | `inventory:count` | Conduct stock counts |
| | `inventory:transfer` | Initiate and receive stock transfers |
| | `inventory:write-off` | Write off stock |
| **Purchasing** | | |
| | `purchasing:read` | View purchase orders and receipts |
| | `purchasing:create` | Create and edit draft POs |
| | `purchasing:approve` | Approve or reject POs |
| | `purchasing:receive` | Record goods receiving |
| | `purchasing:return` | Process supplier returns |
| **Retail Sales** | | |
| | `sales:create` | Process retail sales |
| | `sales:read` | View sales history |
| | `sales:discount-override` | Apply discounts above configured threshold |
| | `sales:price-override` | Override listed prices |
| | `sales:void` | Void a completed sale |
| | `sales:return` | Process retail returns and refunds |
| **Wholesale** | | |
| | `wholesale:read` | View quotations, orders, invoices |
| | `wholesale:create` | Create quotations and sales orders |
| | `wholesale:edit` | Edit draft documents |
| | `wholesale:invoice` | Issue wholesale invoices (dispatch) |
| | `wholesale:pay` | Record wholesale payments |
| | `wholesale:credit` | Issue credit notes |
| | `wholesale:credit-approve` | Approve credit sales |
| **Repair** | | |
| | `repair:read` | View repair jobs |
| | `repair:create` | Create job cards |
| | `repair:edit` | Edit job card details |
| | `repair:diagnose` | Record diagnosis and estimates |
| | `repair:parts` | Reserve and consume parts |
| | `repair:status` | Update job status |
| | `repair:invoice` | Generate repair invoices |
| | `repair:pay` | Record repair payments |
| | `repair:close` | Close completed job cards |
| **Finance** | | |
| | `finance:read` | View financial reports |
| | `finance:pay` | Record supplier payments |
| **Reports** | | |
| | `reports:read` | Access operational reports |
| | `reports:finance` | Access financial reports |
| | `reports:audit` | Access audit log |
| | `reports:export` | Export reports to CSV/XLSX |
| **Settings** | | |
| | `settings:read` | View system settings |
| | `settings:edit` | Modify system settings |
| **Branches** | | |
| | `branches:read` | View branch list |
| | `branches:create` | Create branches and warehouses |
| | `branches:edit` | Edit branch details |
| | `roles:read` | View roles |
| | `roles:create` | Create custom roles |
| | `roles:edit` | Edit role permissions |
| | `roles:delete` | Delete custom roles |

---

## 3. Role-to-Permission Mapping

| Permission | R-01 Admin | R-02 Owner | R-03 Manager | R-04 Inventory | R-05 Purchasing | R-06 Cashier | R-07 Wholesale | R-08 Technician | R-09 Service Desk | R-10 Accountant | R-11 Auditor | R-12 Report Viewer |
|-----------|-----------|-----------|-------------|---------------|----------------|-------------|---------------|----------------|------------------|----------------|-------------|------------------|
| users:read | ✅ | | | | | | | | | | | |
| users:create | ✅ | | | | | | | | | | | |
| users:edit | ✅ | | | | | | | | | | | |
| users:assign-roles | ✅ | | | | | | | | | | | |
| products:read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| products:read-cost | ✅ | ✅ | ✅ | | ✅ | | | | | ✅ | | |
| products:create | ✅ | | | | ✅ | | | | | | | |
| products:edit | ✅ | | ✅* | | ✅ | | | | | | | |
| products:archive | ✅ | | ✅* | | | | | | | | | |
| price-lists:read | ✅ | ✅ | ✅ | | ✅ | | | | | ✅ | | |
| price-lists:edit | ✅ | | ✅* | | ✅ | | | | | ✅ | | |
| customers:read | ✅ | ✅ | ✅ | | | ✅ | ✅ | | ✅ | ✅ | ✅ | |
| customers:create | ✅ | | ✅ | | | ✅ | ✅ | | ✅ | | | |
| customers:edit | ✅ | | ✅ | | | | | | | | | |
| customers:credit | ✅ | ✅ | ✅ | | | | | | | ✅ | | |
| suppliers:read | ✅ | ✅ | ✅ | | ✅ | | | | | ✅ | ✅ | |
| suppliers:create | ✅ | | | | ✅ | | | | | | | |
| suppliers:edit | ✅ | | | | ✅ | | | | | ✅ | | |
| inventory:read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅* | ✅* | ✅* | ✅ | |
| inventory:adjust | ✅ | | ✅* | ✅* | | | | | | | | |
| inventory:approve | ✅ | ✅ | ✅ | | | | | | | | | |
| inventory:count | ✅ | | ✅ | ✅ | | | | | | | | |
| inventory:transfer | ✅ | | ✅ | ✅ | | | | | | | | |
| inventory:write-off | ✅ | | ✅* | | | | | | | | | |
| purchasing:read | ✅ | ✅ | ✅ | ✅ | ✅ | | | | | ✅ | ✅ | |
| purchasing:create | ✅ | | | | ✅ | | | | | | | |
| purchasing:approve | ✅ | ✅ | ✅ | | | | | | | | | |
| purchasing:receive | ✅ | | ✅ | ✅ | ✅ | | | | | | | |
| purchasing:return | ✅ | | ✅ | | ✅ | | | | | | | |
| sales:create | ✅ | | ✅ | | | ✅ | | | | | | |
| sales:read | ✅ | ✅ | ✅ | | | ✅† | | | | ✅ | ✅ | |
| sales:discount-override | ✅ | ✅ | ✅ | | | | | | | | | |
| sales:price-override | ✅ | ✅ | ✅ | | | | | | | | | |
| sales:void | ✅ | | ✅ | | | | | | | | | |
| sales:return | ✅ | | ✅ | | | | | | | | | |
| wholesale:read | ✅ | ✅ | ✅ | | | | ✅ | | | ✅ | ✅ | |
| wholesale:create | ✅ | | ✅ | | | | ✅ | | | | | |
| wholesale:edit | ✅ | | ✅ | | | | ✅ | | | | | |
| wholesale:invoice | ✅ | | ✅ | | | | ✅ | | | | | |
| wholesale:pay | ✅ | | | | | | ✅ | | | ✅ | | |
| wholesale:credit | ✅ | | ✅ | | | | ✅* | | | ✅ | | |
| wholesale:credit-approve | ✅ | ✅ | ✅ | | | | | | | ✅ | | |
| repair:read | ✅ | ✅ | ✅ | | | | | ✅† | ✅ | ✅ | ✅ | |
| repair:create | ✅ | | ✅ | | | | | | ✅ | | | |
| repair:edit | ✅ | | ✅ | | | | | | ✅ | | | |
| repair:diagnose | ✅ | | | | | | | ✅ | | | | |
| repair:parts | ✅ | | | | | | | ✅ | | | | |
| repair:status | ✅ | | ✅ | | | | | ✅ | ✅ | | | |
| repair:invoice | ✅ | | ✅ | | | | | | ✅ | | | |
| repair:pay | ✅ | | ✅ | | | | | | ✅ | | | |
| repair:close | ✅ | | ✅ | | | | | | ✅ | | | |
| reports:read | ✅ | ✅ | ✅ | ✅* | ✅* | | ✅* | | | ✅ | ✅ | ✅ |
| reports:finance | ✅ | ✅ | ✅ | | | | | | | ✅ | | |
| reports:audit | ✅ | ✅ | ✅ | | | | | | | ✅ | ✅ | |
| reports:export | ✅ | ✅ | ✅ | | | | | | | ✅ | | |
| settings:read | ✅ | | | | | | | | | | | |
| settings:edit | ✅ | | | | | | | | | | | |
| branches:create | ✅ | | | | | | | | | | | |
| branches:edit | ✅ | | | | | | | | | | | |
| roles:read | ✅ | | | | | | | | | | | |
| roles:create | ✅ | | | | | | | | | | | |
| roles:edit | ✅ | | | | | | | | | | | |

`*` = Permission requires additional approval action by a higher role, or is scoped  
`†` = Own records only (cashier sees own sales; technician sees own jobs)

---

## 4. NestJS Implementation Pattern

```typescript
// Decorator on endpoint
@Post()
@UseGuards(JwtAuthGuard, RbacGuard)
@RequirePermission('sales:create')
async createSale(@Body() dto: CreateSaleDto, @CurrentUser() user: UserPayload) {
  return this.salesService.createSale(dto, user);
}

// Guard checks:
// 1. JWT is valid and not expired
// 2. User.isActive = true
// 3. User's combined role permissions include 'sales:create'
// 4. BranchScopeGuard: dto.branchId is in user.assignedBranchIds

// If any check fails:
// 401 Unauthorized — missing/invalid/expired token
// 403 Forbidden — authenticated but lacks permission
```

---

## 5. Branch Scope Enforcement

```typescript
// In every service method that reads branch-specific data:
async getSales(branchId: string, user: UserPayload): Promise<Sale[]> {
  if (!user.isGlobalScope && !user.assignedBranchIds.includes(branchId)) {
    throw new ForbiddenException('Access to this branch is not permitted');
  }
  return this.prisma.sale.findMany({ where: { branchId, ...filters } });
}

// Global scope roles: ADMIN, BUSINESS_OWNER, ACCOUNTANT, AUDITOR
// Branch-scoped roles: MANAGER, CASHIER, INVENTORY_CONTROLLER, etc.
```
