# EIMS — Navigation and Screen Inventory
**Version:** 1.0  
**Phase:** 3 — UX and Interface Design  
**Last Updated:** 2025-07

---

## Screen Inventory

| # | Screen | Route | Role Access | Priority |
|---|--------|-------|------------|---------|
| **SHARED** | | | | |
| 01 | Login | /login | All | Must |
| 02 | Forgot Password | /forgot-password | All | Must |
| 03 | Dashboard | / | All (role-aware) | Should |
| **RETAIL** | | | | |
| 04 | POS — New Sale | /pos | Cashier, Manager | Must |
| 05 | POS — Payment | /pos/payment | Cashier, Manager | Must |
| 06 | POS — Receipt | /pos/receipt/:id | Cashier, Manager | Must |
| 07 | Sales History | /sales | Manager, Owner, Accountant | Must |
| 08 | Sale Detail | /sales/:id | Manager, Owner, Accountant | Must |
| 09 | Sale Void | /sales/:id/void | Manager | Should |
| 10 | Retail Return | /returns/retail/new | Manager | Must |
| **WHOLESALE** | | | | |
| 11 | Quotations List | /wholesale/quotations | Wholesale Rep, Manager | Must |
| 12 | New Quotation | /wholesale/quotations/new | Wholesale Rep, Manager | Must |
| 13 | Quotation Detail | /wholesale/quotations/:id | Wholesale Rep, Manager | Must |
| 14 | Sales Orders List | /wholesale/orders | Wholesale Rep, Manager | Must |
| 15 | Sales Order Detail | /wholesale/orders/:id | Wholesale Rep, Manager | Must |
| 16 | Wholesale Invoices | /wholesale/invoices | Wholesale Rep, Manager, Accountant | Must |
| 17 | Invoice Detail | /wholesale/invoices/:id | Wholesale Rep, Manager, Accountant | Must |
| 18 | Record Payment | /wholesale/invoices/:id/payment | Wholesale Rep, Accountant | Must |
| 19 | Wholesale Return / Credit Note | /wholesale/returns/new | Manager | Should |
| **REPAIR** | | | | |
| 20 | Repair Jobs List | /repair | Service Desk, Technician, Manager | Must |
| 21 | New Job Card | /repair/new | Service Desk | Must |
| 22 | Job Card Detail | /repair/:id | Service Desk, Technician, Manager | Must |
| 23 | Diagnosis Entry | /repair/:id/diagnosis | Technician | Must |
| 24 | Parts Used | /repair/:id/parts | Technician | Must |
| 25 | Repair Invoice | /repair/:id/invoice | Service Desk | Must |
| **INVENTORY** | | | | |
| 26 | Stock Overview | /inventory | Manager, Inventory, Owner | Must |
| 27 | Product Stock Detail | /inventory/product/:id | Manager, Inventory | Must |
| 28 | Stock Movement History | /inventory/movements | Manager, Inventory, Auditor | Must |
| 29 | New Adjustment | /inventory/adjustments/new | Inventory Controller | Must |
| 30 | Stock Count — Start | /inventory/counts/new | Manager, Inventory | Must |
| 31 | Stock Count — Entry | /inventory/counts/:id | Manager, Inventory | Must |
| 32 | Stock Count — Review | /inventory/counts/:id/review | Manager | Must |
| 33 | Transfers List | /inventory/transfers | Manager, Inventory | TBD |
| 34 | New Transfer | /inventory/transfers/new | Manager, Inventory | TBD |
| **PURCHASING** | | | | |
| 35 | Purchase Orders List | /purchasing | Purchasing Officer, Manager | Must |
| 36 | New Purchase Order | /purchasing/new | Purchasing Officer | Must |
| 37 | PO Detail | /purchasing/:id | Purchasing Officer, Manager | Must |
| 38 | Receive Goods | /purchasing/:id/receive | Inventory, Purchasing | Must |
| 39 | Suppliers List | /suppliers | Purchasing Officer, Manager | Must |
| 40 | Supplier Detail | /suppliers/:id | Purchasing Officer, Manager | Must |
| **CATALOG** | | | | |
| 41 | Products List | /products | All operational roles | Must |
| 42 | Product Detail / Edit | /products/:id | Admin, Purchasing | Must |
| 43 | New Product | /products/new | Admin, Purchasing | Must |
| 44 | Categories | /products/categories | Admin, Purchasing | Must |
| 45 | Brands | /products/brands | Admin, Purchasing | Must |
| 46 | Price Lists | /products/prices | Admin, Accountant | Must |
| **CUSTOMERS** | | | | |
| 47 | Customers List | /customers | Cashier, Wholesale Rep, Service Desk | Must |
| 48 | Customer Detail | /customers/:id | Operational roles | Must |
| 49 | New Customer | /customers/new | Cashier, Wholesale Rep, Service Desk | Must |
| **REPORTS** | | | | |
| 50 | Stock On Hand Report | /reports/stock | Manager, Owner, Accountant | Must |
| 51 | Stock Movement Report | /reports/movements | Manager, Owner, Auditor | Must |
| 52 | Retail Sales Report | /reports/retail-sales | Manager, Owner, Accountant | Must |
| 53 | Wholesale Sales Report | /reports/wholesale-sales | Manager, Owner, Accountant | Must |
| 54 | Repair Revenue Report | /reports/repair | Manager, Owner, Accountant | Must |
| 55 | Receivables Report | /reports/receivables | Manager, Owner, Accountant | Should |
| 56 | Payables Report | /reports/payables | Manager, Owner, Accountant | Should |
| 57 | Audit Log | /reports/audit | Admin, Owner, Auditor | Must |
| **ADMINISTRATION** | | | | |
| 58 | Users List | /admin/users | Admin | Must |
| 59 | User Detail / Edit | /admin/users/:id | Admin | Must |
| 60 | Roles & Permissions | /admin/roles | Admin | Must |
| 61 | System Settings | /admin/settings | Admin | Must |

**Total screens: 61**  
Must: 48 | Should: 8 | TBD: 2 (transfers — depends on branch count decision)
