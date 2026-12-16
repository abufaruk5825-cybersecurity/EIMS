# EIMS — Stakeholder and User-Role Responsibility Matrix
**Version:** 2.0 — Final Draft for Customer Approval  
**Status:** Awaiting Customer Approval (GATE 1)  
**Last Updated:** 2025-07

---

## 1. Stakeholder Map

| Stakeholder | Type | Key Concerns | Involvement in Discovery |
|-------------|------|--------------|-------------------------|
| Business Owner | Executive Sponsor | Profitability, stock accuracy, real-time overview, audit protection | Reviews all deliverables; final approver |
| System Administrator | Technical Owner | User setup, role management, settings, security | Approves permission matrix |
| Branch / Store Manager | Operational Lead | Branch performance, staff oversight, approvals | Reviews workflows |
| Inventory Controller | Operational | Stock counts, adjustments, discrepancies | Reviews inventory section |
| Purchasing Officer | Procurement | Suppliers, POs, receiving, payables | Reviews purchasing section |
| Cashier / Salesperson | Retail Front-line | Fast checkout, payment recording | Reviews retail workflow |
| Wholesale Sales Rep | Wholesale Front-line | Quotations, orders, credit, invoicing | Reviews wholesale workflow |
| Technician | Repair Operations | Job cards, parts, diagnosis, job status | Reviews repair workflow |
| Service Desk Staff | Repair Front-line | Customer intake, job creation, billing | Reviews repair workflow |
| Accountant / Finance | Financial Oversight | Revenue, payables, receivables, reconciliation | Reviews financial sections |
| Auditor | Compliance | Immutable audit trail, role logs | Reviews security/audit section |

---

## 2. User Roles

Twelve roles are proposed. The customer must confirm names, merge any roles that one person will hold, and confirm separation of duties where it matters.

| Role ID | Role Name | Operation Scope | Primary Responsibilities |
|---------|-----------|----------------|--------------------------|
| R-01 | System Administrator | All | Full system access; user management; settings; integrations; backup |
| R-02 | Business Owner | All | View all data; approve high-value transactions; override decisions |
| R-03 | Branch Manager | Assigned Branch | Day-to-day operations; approve discounts, returns, adjustments, POs |
| R-04 | Inventory Controller | Assigned Warehouse | Stock counts; adjustments; transfers; stock management (no sales) |
| R-05 | Purchasing Officer | All | Create and manage POs; receive goods; manage suppliers |
| R-06 | Cashier / Salesperson | Retail | POS checkout; payment recording; receipt printing |
| R-07 | Wholesale Sales Rep | Wholesale | Quotations; sales orders; invoicing; payment recording |
| R-08 | Technician | Repair | View assigned jobs; record diagnosis; record parts used; update job status |
| R-09 | Service Desk | Repair | Create job cards; customer intake; assign technician; issue repair invoice |
| R-10 | Accountant | Finance | View all financial records; manage payables/receivables; approve credit |
| R-11 | Auditor | All (read-only) | View all records and audit logs; no create/edit/delete |
| R-12 | Report Viewer | Configured scope | Access to configured reports only; no transactional access |

**Small-business note:** In a small operation, one person may hold multiple roles (e.g., the manager may also be the cashier, or the technician may also handle service desk duties). The system supports assigning multiple roles to one user. Customer to confirm expected staffing model.

---

## 3. Role Responsibilities by Function

### 3.1 Retail Operation

| Responsibility | Role | Notes |
|---------------|------|-------|
| Process POS sale | R-06 Cashier | Primary actor |
| Apply standard discount | R-06 Cashier | Up to configured threshold |
| Authorize above-threshold discount | R-03 Branch Manager | Manager PIN or approval action |
| Override sale price | R-03 Branch Manager | Logged in audit trail |
| Void a sale (same day) | R-03 Branch Manager | Cannot be done by cashier alone |
| Process retail return | R-03 Branch Manager | Cashier initiates; manager approves |
| View own sales history | R-06 Cashier | Own transactions only |
| View all retail sales | R-02 Owner, R-03 Manager, R-10 Accountant | Branch-scoped for manager |

### 3.2 Wholesale Operation

| Responsibility | Role | Notes |
|---------------|------|-------|
| Create quotation | R-07 Wholesale Rep | Primary actor |
| Convert quotation to sales order | R-07 Wholesale Rep | Stock reserved at this step |
| Approve credit sale | R-03 Manager, R-10 Accountant | Requires credit policy decision |
| Issue wholesale invoice | R-07 Wholesale Rep | Immutable after issuance |
| Record wholesale payment | R-07 Wholesale Rep, R-10 Accountant | Both can record |
| Process wholesale return / credit note | R-03 Manager | With approval |
| View wholesale reports | R-02 Owner, R-03 Manager, R-10 Accountant | Branch-scoped for manager |

### 3.3 Repair Operation

| Responsibility | Role | Notes |
|---------------|------|-------|
| Create repair job card | R-09 Service Desk | Primary actor at intake |
| Assign technician | R-09 Service Desk, R-03 Manager | Either can assign |
| Record diagnosis and estimate | R-08 Technician | Primary actor |
| Present estimate to customer | R-09 Service Desk | Customer approval step |
| Record parts reserved | R-08 Technician | Auto-reserves in inventory |
| Record parts consumed | R-08 Technician | Deducts from shared inventory |
| Update job status | R-08 Technician, R-09 Service Desk | Both can update |
| Issue repair invoice | R-09 Service Desk | At collection |
| Close job card | R-09 Service Desk | After payment confirmed |
| View repair history | R-02 Owner, R-03 Manager, R-09 Service Desk, R-10 Accountant | Technician sees own jobs |

### 3.4 Inventory and Purchasing

| Responsibility | Role | Notes |
|---------------|------|-------|
| View stock levels | All operational roles | Branch-scoped |
| Create stock adjustment | R-04 Inventory Controller | Requires reason code |
| Approve stock adjustment | R-03 Manager, R-02 Owner | Depending on threshold |
| Conduct stock count | R-03 Manager, R-04 Inventory Controller | |
| Approve stock count variance | R-03 Manager, R-02 Owner | |
| Initiate stock transfer | R-03 Manager, R-04 Inventory Controller | Multi-warehouse only |
| Write off stock | R-03 Manager (with R-02 approval above threshold) | |
| Create purchase order | R-05 Purchasing Officer | |
| Approve purchase order | R-03 Manager, R-02 Owner | ❓ approval required TBD |
| Receive goods | R-04 Inventory Controller, R-05 Purchasing Officer | |
| Manage suppliers | R-05 Purchasing Officer | |
| Record supplier payment | R-10 Accountant | |

### 3.5 Administration

| Responsibility | Role | Notes |
|---------------|------|-------|
| Create / deactivate users | R-01 Admin | Only Admin |
| Assign roles | R-01 Admin | Only Admin |
| Configure system settings | R-01 Admin | Only Admin |
| Configure tax rates | R-01 Admin | Tax rules pending |
| Configure price lists | R-01 Admin, R-10 Accountant | |
| View audit log | R-01 Admin, R-02 Owner, R-11 Auditor, R-10 Accountant | |
| Export sensitive reports | R-01 Admin, R-02 Owner, R-10 Accountant | Logged |

---

## 4. Permission Matrix

**Legend:** ✅ Full access | 👁 Read only | 📝 Own records only | ⚙ With approval | ❌ No access | ❓ TBD

### 4.1 Product Catalog

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| View products | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 👁 | 👁 | 👁 |
| View cost price | ✅ | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Create / edit product | ✅ | ❌ | ⚙ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Archive product | ✅ | ❌ | ⚙ | ❌ | ⚙ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Manage categories / brands | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Manage retail price list | ✅ | ❌ | ⚙ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Manage wholesale price list | ✅ | ❌ | ⚙ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |

### 4.2 Inventory

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| View stock levels | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 |
| View stock movements | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | 👁 | ❌ |
| Create stock adjustment | ✅ | ❌ | ⚙ | ⚙ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Approve stock adjustment | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Conduct stock count | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Approve stock count variance | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Initiate stock transfer | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Write off stock | ✅ | ❌ | ⚙ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Reserve parts for repair | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |

### 4.3 Purchasing

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| View purchase orders | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | 👁 | ❌ |
| Create / edit PO (draft) | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Submit PO for approval | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Approve / reject PO | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Receive goods | ✅ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Create / edit suppliers | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Record supplier payment | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Process supplier return | ✅ | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

### 4.4 Retail Sales

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| Process retail sale | ✅ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Apply discount ≤ threshold | ✅ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Apply discount > threshold | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Override price | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Void completed sale | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Process retail return | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View all retail sales | ✅ | ✅ | ✅ | ❌ | ❌ | 📝 | ❌ | ❌ | ❌ | ✅ | 👁 | ❌ |
| Create / edit customers | ✅ | ❌ | ✅ | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |

### 4.5 Wholesale Sales

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| Create quotation | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Convert to sales order | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Apply wholesale pricing | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Approve credit sale | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Issue wholesale invoice | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Record wholesale payment | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Issue credit note | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ⚙ | ❌ | ❌ | ✅ | ❌ | ❌ |
| View wholesale orders | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ✅ | 👁 | ❌ |

### 4.6 Repair and Service

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| Create repair job card | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Assign technician | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Record diagnosis | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Record parts reserved / consumed | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Update job status | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Issue repair invoice | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Close job card | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ |
| View all repair jobs | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | 📝 | ✅ | ✅ | 👁 | ❌ |

### 4.7 Administration

| Permission | R-01 | R-02 | R-03 | R-04 | R-05 | R-06 | R-07 | R-08 | R-09 | R-10 | R-11 | R-12 |
|-----------|------|------|------|------|------|------|------|------|------|------|------|------|
| Create / deactivate users | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Assign roles | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Configure system settings | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View audit log | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ |
| Access operational reports | ✅ | ✅ | ✅ | 👁 | 👁 | ❌ | 👁 | ❌ | ❌ | ✅ | 👁 | 👁 |
| Export financial reports | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | 👁 |

---

## 5. Data Visibility by Branch / Warehouse

| Role | Visible Scope |
|------|--------------|
| R-01 System Administrator | All branches and warehouses |
| R-02 Business Owner | All branches and warehouses |
| R-03 Branch Manager | Own branch only (summary view of others TBD — ❓) |
| R-04 Inventory Controller | Own warehouse only |
| R-05 Purchasing Officer | All warehouses (for ordering and receiving) |
| R-06 Cashier | Own POS terminal / branch only |
| R-07 Wholesale Sales Rep | ❓ All branches for stock availability check; own branch for orders |
| R-08 Technician | Own workshop / branch only |
| R-09 Service Desk | Own branch only |
| R-10 Accountant | All branches (financial view) |
| R-11 Auditor | All branches and warehouses (read-only) |
| R-12 Report Viewer | Configured at setup per user |

---

## 6. Open Role Decisions

| # | Decision | Status |
|---|---------|--------|
| RD-001 | Confirm role names match the business's own terminology | Pending |
| RD-002 | Confirm whether one person will hold Branch Manager + Inventory Controller roles | Pending |
| RD-003 | Confirm whether Cashier and Wholesale Sales Rep can be the same person | Pending |
| RD-004 | Confirm whether Technician and Service Desk are always separate (small shops may combine) | Pending |
| RD-005 | Confirm credit sale approval authority (who exactly can approve a credit sale) | Pending |
| RD-006 | Confirm discount threshold values (what % triggers manager approval) | Pending |
| RD-007 | Confirm which roles see cost prices vs. selling prices only | Pending |
| RD-008 | Confirm whether Branch Manager can see summarized performance of other branches | Pending |
| RD-009 | Confirm whether Wholesale Sales Rep needs cross-branch stock visibility | Pending |

---

*This matrix is based on standard electronics business practice. Customer must review and confirm all roles and permissions before development begins. No permissions are hard-coded — RBAC will be configurable.*
