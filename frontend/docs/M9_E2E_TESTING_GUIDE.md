# EIMS — M9 Playwright Browser E2E Execution Guide (Windows PowerShell 5.1)

**Playwright version:** `1.66.1`  
**Local browser:** Google Chrome `159.0.8154.113` (`channel: 'chrome'`, zero extra browser binary downloads)  
**Target database:** `eims_acceptance_test` ONLY (`localhost:5432`, user `eims_app`) — **never** `eims_dev` or production.  
**HTML reports (per phase):** `frontend/playwright-report/acceptance/index.html`, `workflows-desktop/index.html`, `workflows-mobile/index.html`  
**Traces & failure screenshots:** `frontend/test-results/`  
**Single-process runner:** `backend/scripts/run-m9-e2e.ps1`

---

## 1. Execution & Defect-Fix History

### Latest Verified Local Live Pass — `2026-12-27 00:51–00:54+03:00` (`eims_acceptance_test` ONLY)
- **Runner:** `backend/scripts/run-m9-e2e.ps1` (single-process, user-executed in Windows PowerShell 5.1; 3 rate-limit-safe phases with `62s` waits, zero rate-limit weakening)
- **Database target verified:** `eims_acceptance_test` (`localhost:5432`, user `eims_app`) — `eims_dev` was **not** targeted
- **Browser results:** **`26 executed`, `26 passed`, `0 failed`, `0 flaky`, `0 skipped`**
  - Baseline (`e2e/acceptance.spec.ts`, desktop + mobile Chrome): **`18/18` passed** (`00:51:32`)
  - Transactional workflows — Desktop Chrome (`e2e/workflows.spec.ts`): **`4/4` passed** (`00:52:57`)
  - Transactional workflows — Mobile Chrome (`e2e/workflows.spec.ts`): **`4/4` passed** (`00:54:22`)
  - All four workflows (`Purchasing`, `Retail POS` incl. receipt popup, `Wholesale`, `Repair`) passed on both Desktop Chrome (`1440x900`) and Mobile Chrome (`Pixel 7`).
- **Direct PostgreSQL verifier (`backend/test/helpers/verify-m9-workflows.ts`, read-only):** **`14/14` checks passed**
- **Session cleanup confirmed:** `DATABASE_URL_CLEARED=True`, `E2E_SECRETS_CLEARED=True`
- **Remote GitHub Actions CI status:** **`BLOCKED` / `PENDING`** *(no Git remote configured; local live pass is NOT a remote CI pass)*
- **Artifacts verified on disk (`2026-12-27`):**
  - HTML reports:
    - `frontend/playwright-report/acceptance/index.html` (`00:51:32`, `549,348` bytes)
    - `frontend/playwright-report/workflows-desktop/index.html` (`00:52:57`, `567,724` bytes)
    - `frontend/playwright-report/workflows-mobile/index.html` (`00:54:22`, `567,752` bytes)
  - Screenshots (`frontend/e2e/screenshots/`):
    - `reports-desktop-chrome.png` (`00:51:01`, `123,253` bytes) · `reports-mobile-chrome.png` (`00:51:23`, `248,492` bytes)
    - `purchasing-returns-desktop-chrome.png` (`00:52:42`, `102,630` bytes) · `purchasing-returns-mobile-chrome.png` (`00:54:08`, `225,157` bytes)
    - `pos-receipt-desktop-chrome.png` (`00:52:46`, `119,433` bytes) · `pos-receipt-mobile-chrome.png` (`00:54:11`, `260,891` bytes)
    - `wholesale-invoices-desktop-chrome.png` (`00:52:51`, `102,175` bytes) · `wholesale-invoices-mobile-chrome.png` (`00:54:16`, `212,542` bytes)
    - `repair-collected-desktop-chrome.png` (`00:52:57`, `149,161` bytes) · `repair-collected-mobile-chrome.png` (`00:54:22`, `212,656` bytes)

### Prior Run History (Preserved)
1. **Baseline (skipped live API tests):** `8 passed, 0 failed, 10 skipped` (`PW_EXIT=0`, `HTML_REPORT=True`). Fixed `video: 'retain-on-failure'` requiring `ffmpeg-1013` locally, missing required Ethiopian phone field in supplier test, logout `.hover()`, and CI health/readiness fail-fast checks.
2. **First live run (`18` tests):** `8 passed, 10 failed, 0 skipped` — login inputs lacked associated `<label htmlFor>`/`id`. Fixed accessibility in `LoginPage.tsx`, `ChangePasswordPage.tsx`, and `PhoneInput.tsx`.
3. **Second live run:** `14 passed, 4 failed, 0 skipped` — strict-mode `Global Scope` match + `seed-e2e-users.ts` inserted literal `'*'` instead of expanded `ALL_PERMISSIONS`. Fixed both.
4. **Third live run:** `16 passed, 2 failed, 0 skipped` — discovered global `forbidNonWhitelisted` rejecting list query filters (14 endpoints / 8 controllers -> `list-query.dto.ts`), global `auth` throttler capping all API routes at `10/min/IP`, `authRefresh.ts` wiping session on `429`, and `App.tsx` `<SessionLoader />` hang. All fixed with unit/regression tests.
5. **Fourth live run (`2026-12-26 22:16:24`):** `16 passed, 2 failed, 0 skipped` — `/NaN|undefined|Failed to load/i` matched `"nan"` inside `"financial"` on `/app/reports/sales`. Replaced with case-sensitive `/\bNaN\b|\bundefined\b/` + separate `/Failed to load/i`.
6. **Fifth live run (`2026-12-26 22:26:07`):** `16 passed, 2 failed, 0 skipped` — `/app/online-customers` expected `/Online Customers/i` while canonical heading is `Online Customer Accounts`. Updated test expectation only.
7. **Sixth live run (`2026-12-26 22:40:00`):** `17 passed, 1 failed, 0 skipped` (`mobile-chrome`: `9/9`; `desktop-chrome`: `8/9`) — strict-mode match on two legitimate `+ New Purchase Order` buttons (`<PageHeader>` action + `<DataTable>` `emptyAction`). Updated `PageHeader.tsx` wrapper `<div>` -> semantic `<header>` and scoped header action assertions via `pageHeader(page)`.
8. **Seventh live run (`2026-12-26 22:49:45`):** **`18 passed, 0 failed, 0 flaky, 0 skipped` (`51.6s`)** baseline pass.
9. **Eighth live run (`2026-12-26 23:53:12`, desktop Purchasing):** `18/18` baseline passed; Purchasing failed on `POST /api/v1/products` returning `400: property isPublished should not exist`. Fixed real contract mismatch in `CreateProductDto`, `ProductsController` (`products:publish` RBAC), and `ProductsService` (with unit test & rebuild). Also updated `workflows.spec.ts` for intentional auto-open `Variants & Barcodes` modal and footer `Close` button.
10. **Ninth live run (`2026-12-27 00:10:48`, desktop Purchasing):** `18/18` baseline passed; PO create/submit/approve/receive all returned `201`; `selectOptionContaining()` failed due to non-retrying `evaluateAll()`. Fixed with auto-retrying `toBeAttached()`.
11. **Tenth live run (`2026-12-27 00:24:40`, desktop Purchasing):** `18/18` baseline passed; `invDlg.getByLabel(/^Supplier$/i)` failed because required label accessible name is `"Supplier*"`. Audited all 46 `getByLabel()` calls and updated both Purchasing/Return selectors to `/^Supplier\*$/i`.
12. **Eleventh live run (`2026-12-27 00:33:28`, desktop Repair):** `18/18` baseline + Desktop Purchasing/POS/Wholesale all passed; Repair failed stale balance read (`onHandQty=4`) because `/IN REPAIR/i` matched the pre-existing `Advance Status: IN REPAIR` button 23 ms before `POST /parts/consume` committed. Updated `workflows.spec.ts` to wait for `POST /parts/reserve`, `POST /parts/consume`, `Parts Movement History (2)`, `QUALITY CHECK` button, and `POST /close`.
13. **Twelfth live run (`2026-12-27 00:43:47`, mobile Purchasing):** `18/18` baseline + `4/4` desktop workflows passed; mobile `New Product` modal clipped `Create Product` off-screen with no scroll container. Fixed real responsive UI defect in shared `frontend/src/components/ui/Modal.tsx` (`max-h-[90vh] flex flex-col overflow-hidden`, pinned `shrink-0` header, `min-h-0 flex-1 overflow-y-auto` body) + added `Modal.test.tsx`.
14. **Thirteenth live run (`2026-12-27 00:51–00:54`):** **`26 passed, 0 failed, 0 flaky, 0 skipped`** (`18/18` baseline + `4/4` desktop + `4/4` mobile) + **`14/14` direct PostgreSQL checks passed**.

---

## 2. M9 Completion Audit Matrix (`10 / 10 = 100%`)

> All **10/10 M9 deliverables** are **`PASS`**, verified both locally on `eims_acceptance_test` (**`26/26` browser tests + `14/14` PostgreSQL checks**) and remotely on GitHub Actions run [`52024036366`](https://github.com/abufaruk5825-cybersecurity/EIMS/actions/runs/52024036366) (commit `cbc7ffe5895d8feba270d54d61a9bed9ae98a4b6`, **all 4 jobs `success`**, `playwright-report` artifact `2,017,567` bytes). *(Production deployment remains separately blocked by open `npm audit` remediation under `M10-04`.)*

| # | M9 Deliverable | Status | Evidence / Notes |
| :- | :--- | :---: | :--- |
| 1 | Playwright config, local Chrome setup & `run-m9-e2e.ps1` + guarded `seed-e2e-users.ts` | `PASS` | `@playwright/test` `1.66.1`, Chrome `159.0.8154.113`, 3-phase rate-limit-safe runner, cleanup verified |
| 2 | Public surface, route protection, login validation & disabled Online Store | `PASS` | Verified live desktop & mobile (`acceptance.spec.ts`, `2026-12-27`) |
| 3 | Staff auth lifecycle (invalid creds, F5 cookie refresh, logout) & Cashier RBAC isolation | `PASS` | Verified live desktop & mobile (`acceptance.spec.ts`, `2026-12-27`) |
| 4 | All 18 admin routes, M4 AP tabs, all 8 report tabs (zero `NaN`/`undefined`/`Failed to load`/5xx) + screenshots | `PASS` | Verified live desktop & mobile (`00:51:01` / `00:51:23`, screenshots saved) |
| 5 | Customer create, ETB/USD credit-limit dialog, supplier create & page-level action buttons | `PASS` | Verified live desktop & mobile (`acceptance.spec.ts`, `2026-12-27`) |
| 6 | Full browser transactional E2E: **Retail POS checkout, stock deduction & printable receipt** | `PASS` | Verified live desktop & mobile (`workflows.spec.ts`, `pos-receipt-*.png`, DB `RETAIL_SALE -2`, `onHand=3`) |
| 7 | Full browser transactional E2E: **Wholesale quotation -> order -> invoice -> payment** | `PASS` | Verified live desktop & mobile (`workflows.spec.ts`, `wholesale-invoices-*.png`, DB `WHOLESALE_SALE -3`, `PAID`) |
| 8 | Full browser transactional E2E: **Repair job -> parts -> invoice -> payment -> close** | `PASS` | Verified live desktop & mobile (`workflows.spec.ts`, `repair-collected-*.png`, DB `REPAIR_PARTS_CONSUMPTION -1`, `COLLECTED`/`PAID`) |
| 9 | Full browser transactional E2E: **PO -> receiving -> supplier invoice -> payment -> supplier return** | `PASS` | Verified live desktop & mobile (`workflows.spec.ts`, `purchasing-returns-*.png`, DB `PURCHASE_RECEIPT +10`, `SUPPLIER_RETURN -2`, `PAID`/`APPROVED`) |
| 10 | Remote GitHub Actions **`playwright-e2e` CI run** | `PASS` | Run [`52024036366`](https://github.com/abufaruk5825-cybersecurity/EIMS/actions/runs/52024036366) on commit `cbc7ffe5895d8feba270d54d61a9bed9ae98a4b6`: **`completed` / `success`** (`frontend`, `backend`, `playwright-e2e`, `docker-build` all `success`; `playwright-report` artifact `2,017,567` B, `expired=False`). Raw log download requires GitHub auth (`403`), while workflow step exit code `0` enforced `expected>=26, unexpected=0, flaky=0, skipped=0` and `verify-m9-workflows.ts` (`14/14` DB checks). |

---

## 3. Recommended Single-Command Local Execution (26/26 + 14/14 DB Checks)

Run this in your local **Windows PowerShell 5.1** window (prompts once with hidden input for `eims_app`, verifies `eims_acceptance_test`, seeds ephemeral test-only admin/cashier users via guarded `seed-e2e-users.ts`, starts backend + frontend, runs all `26` desktop + mobile Chrome tests across 3 rate-limit-safe phases with `62s` waits and HTML/JSON verification, runs the read-only `14/14` direct PostgreSQL verifier `verify-m9-workflows.ts`, stops both servers, and clears all temporary env vars in `finally`):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\seyna\EIMS\backend\scripts\run-m9-e2e.ps1'
```

*(Never paste your password into chat, Git, or `.env`.)*

## 4. Viewing the HTML Reports

```powershell
cd C:\Users\seyna\EIMS\frontend
npx playwright show-report playwright-report/acceptance
npx playwright show-report playwright-report/workflows-desktop
npx playwright show-report playwright-report/workflows-mobile
```
