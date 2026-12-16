# EIMS — Security Architecture
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Security Design Philosophy

- **Deny by default.** Every endpoint requires authentication and an explicit permission. Nothing is accessible without it.
- **Defense in depth.** Multiple independent layers — network, application, database, and audit — each provide protection independently. Bypassing one layer does not compromise the others.
- **Least privilege.** Users, service accounts, and database roles have only the minimum permissions needed for their function.
- **No trust in client input.** All prices, quantities, totals, permissions, and stock states are validated and recalculated on the server. The client is trusted only for user interaction, not business logic.
- **Audit everything.** Every meaningful action is logged immutably with actor, timestamp, and before/after data.

---

## 2. Security Layers

```
LAYER 1 — NETWORK
  HTTPS / TLS 1.2+ everywhere
  Firewall: only ports 80, 443 exposed publicly
  Database port 5432: internal network only, never publicly exposed
  API server: internal network only; accessible only through reverse proxy

LAYER 2 — TRANSPORT
  Strict-Transport-Security header (HSTS)
  TLS certificate auto-renewal (Let's Encrypt or cloud provider)
  HTTPS redirect from HTTP

LAYER 3 — APPLICATION (NestJS)
  CORS: explicit allowlist of approved origins only
  Helmet.js: security headers (X-Frame-Options, X-Content-Type-Options, CSP)
  Rate limiting: auth endpoints throttled (10 req/min/IP)
  Request size limit: 10MB (prevents large payload attacks)
  Request timeout: 30 seconds

LAYER 4 — AUTHENTICATION
  JWT access tokens (15-minute lifetime)
  Rotating refresh tokens (HTTP-only, Secure, SameSite=Strict cookie)
  Argon2id password hashing
  Account lockout after N failed attempts
  Secure password reset via expiring token

LAYER 5 — AUTHORIZATION
  RBAC guards on every protected endpoint
  Branch/warehouse scope enforcement
  Object-level ownership checks (can this user act on this specific record?)
  No business logic or permissions enforced only in the UI

LAYER 6 — INPUT VALIDATION
  class-validator DTOs on every controller input
  Prisma parameterized queries (no raw SQL string concatenation)
  File upload validation: type, size, content
  Reject unexpected fields (class-transformer whitelist)

LAYER 7 — DATA
  DECIMAL type for all monetary values
  Sensitive data masked in logs and exports (IMEI, card references)
  No passwords, tokens, or secrets in logs, error messages, or API responses
  Soft delete — no hard deletion of transacted records

LAYER 8 — AUDIT
  Immutable audit log for all state-changing actions
  Stock movements ledger: append-only
  Financial document snapshots: immutable after finalization
```

---

## 3. HTTP Security Headers

Implemented via `@nestjs/helmet` on the NestJS application:

| Header | Value | Purpose |
|--------|-------|---------|
| Strict-Transport-Security | `max-age=31536000; includeSubDomains` | Force HTTPS for 1 year |
| X-Content-Type-Options | `nosniff` | Prevent MIME-type sniffing |
| X-Frame-Options | `DENY` | Prevent clickjacking via iframe |
| X-XSS-Protection | `1; mode=block` | Legacy XSS filter |
| Content-Security-Policy | `default-src 'self'; script-src 'self'` | Prevent XSS (tuned per frontend) |
| Referrer-Policy | `strict-origin-when-cross-origin` | Limit referrer header leakage |
| Permissions-Policy | `camera=(), microphone=()` | Restrict browser APIs |

---

## 4. CORS Configuration

```typescript
// main.ts
app.enableCors({
  origin: process.env.ALLOWED_ORIGINS.split(','),
  // e.g. 'https://eims.yourbusiness.com'
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,  // Required for cookies (refresh token)
  maxAge: 86400,      // Browser caches preflight for 24 hours
});
```

Any origin not in the allowlist receives a CORS error. Wildcard `*` is never used in production.

---

## 5. Input Validation and Injection Prevention

### 5.1 SQL Injection Prevention

Prisma uses parameterized queries for all ORM operations. Raw SQL is used only for specific operations (like `SELECT ... FOR UPDATE`) and always uses tagged template literals:

```typescript
// SAFE — parameterized
await tx.$queryRaw`
  SELECT * FROM stock_balances
  WHERE "variantId" = ${variantId}
  AND "warehouseId" = ${warehouseId}
  FOR UPDATE
`;

// NEVER DO THIS
await tx.$queryRawUnsafe(
  `SELECT * FROM stock_balances WHERE id = '${userInput}'`
);
```

### 5.2 DTO Validation

```typescript
// Every controller input is validated with class-validator
export class CreateSaleDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  @IsNotEmpty()
  branchId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentDto)
  payments: PaymentDto[];
}

// Whitelist mode: any extra fields sent by the client are stripped
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,       // Strip unknown fields
  forbidNonWhitelisted: false,  // Don't error on extra; just strip
  transform: true,
}));
```

### 5.3 Mass Assignment Prevention

The whitelist option on `ValidationPipe` ensures that even if a malicious client sends extra fields (e.g., `{"status": "ADMIN", "isActive": true}`), those fields are stripped before the DTO reaches the service.

---

## 6. Sensitive Data Handling

| Data Type | Rule |
|-----------|------|
| Passwords | Hashed with Argon2id before storage. Never logged, never returned in API responses |
| JWT secrets | In environment variables only. Never in source code or config files |
| Database URL | In environment variables only |
| IMEI / Serial numbers | Returned in full only to roles with appropriate permission; masked in audit log entries |
| Payment references | Card/mobile-money references: last 4 chars shown only in non-finance contexts |
| Credit limits | Returned only to roles with `customers:credit` permission |
| Cost prices | Returned only to roles with `products:read-cost` permission |
| Refresh token | Stored hashed in DB. The plain token is sent to client once and never stored plain |

---

## 7. File Upload Security

Product images are the only user-uploaded files in Release 1.

| Check | Implementation |
|-------|---------------|
| Allowed file types | JPEG, PNG, WebP only. Validated by MIME type (not extension) |
| Maximum file size | 5MB per image |
| File content scan | Strip EXIF metadata; validate magic bytes |
| Storage path | Uploaded to configured cloud bucket or `/uploads` directory, never to a web-accessible path without a signed URL |
| Filename | Renamed to a UUID on upload; original filename is never used in storage path |
| Access control | Product images are public (catalog); no user-private documents in Release 1 |

---

## 8. Dependency Security

```
Automated scanning:
  npm audit       — Run on every CI/CD build
  Dependabot      — Weekly automated PR for patched dependencies
  Snyk (optional) — More detailed vulnerability scanning

Policy:
  CRITICAL vulnerabilities: block deployment; fix immediately
  HIGH vulnerabilities: fix within 1 week; documented exception required to merge
  MEDIUM/LOW: fix within next sprint; tracked in backlog

No production dependencies with known CRITICAL CVEs are deployed.
```

---

## 9. Database Security

| Control | Implementation |
|---------|---------------|
| Database port | Never exposed publicly; accessible only from application server on internal network |
| Application DB user | Has only SELECT, INSERT, UPDATE, DELETE on application tables. No DROP, TRUNCATE, or DDL rights |
| Migrations DB user | Separate account with DDL rights; used only during migration; not available to running application |
| Audit log protection | Application user has INSERT only on `audit_logs`. No UPDATE or DELETE granted |
| Stock movement protection | Application user has INSERT only on `stock_movements`. No UPDATE or DELETE granted |
| Connection pooling | PgBouncer or Prisma connection pool; prevents connection exhaustion under load |
| SSL/TLS | Required for all database connections; `sslmode=require` in connection string |

---

## 10. Security Logging

The following events are always written to `audit_logs`:

| Event | Logged Data |
|-------|-----------|
| Login success | userId, email, ipAddress, timestamp |
| Login failure | email (attempted), ipAddress, failureReason, timestamp |
| Account locked | userId, ipAddress, timestamp |
| Password changed | userId, ipAddress, timestamp |
| Password reset | userId, ipAddress, timestamp |
| User created | actorId, newUserId, email, assignedRoles |
| User deactivated | actorId, targetUserId |
| Role changed | actorId, targetUserId, oldRoles, newRoles |
| Sale voided | actorId, saleId, reason |
| Stock adjustment | actorId, variantId, quantity, reasonCode |
| PO approved/rejected | actorId, poId, decision |
| System settings changed | actorId, settingKey, oldValue, newValue |
| Sensitive report exported | actorId, reportType, filters, timestamp |

Logs never contain passwords, tokens, full payment card numbers, or full IMEI values.

---

## 11. Security Checklist for Each Release

Before every production deployment:

- [ ] `npm audit` passes with no CRITICAL or HIGH vulnerabilities
- [ ] All environment variables reviewed; no secrets in source code
- [ ] CORS allowlist contains only production domain(s)
- [ ] `NODE_ENV=production` set; debug mode off
- [ ] Database credentials are production-specific (not shared with staging)
- [ ] Swagger/OpenAPI UI disabled in production (or access-controlled)
- [ ] Application user has no DDL rights on the database
- [ ] Backup verified within 24 hours of deployment
- [ ] Rate limiting confirmed active on auth endpoints
- [ ] HTTPS certificate valid and auto-renewal confirmed

---

## 12. Known Limitations and Deferred Security Items

| Item | Status | Note |
|------|--------|------|
| Multi-factor authentication (MFA) | Deferred | Not in Release 1 scope; recommended for admin accounts |
| IP allowlisting for admin accounts | Deferred | Recommended for Business Owner and Admin roles |
| Penetration testing | Pre-launch | Recommended before first production go-live |
| WAF (Web Application Firewall) | Deferred | Recommended for production if cloud-hosted |
| Intrusion detection / SIEM | Deferred | Out of scope for Release 1 |
| Data residency compliance | Pending OD-001 | Depends on country confirmation |
| GDPR / local privacy law compliance | Pending OD-001 | Customer data retention and deletion policies depend on jurisdiction |
