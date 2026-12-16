# EIMS — Authentication and Authorization Design
**Version:** 1.0  
**Phase:** 2 — Architecture and Database Design  
**Last Updated:** 2025-07

---

## 1. Authentication Strategy

**JWT with rotating refresh tokens.**

| Token | Lifetime | Storage | Purpose |
|-------|---------|---------|---------|
| Access token | 15 minutes | Memory (JS variable) | Authenticate every API request |
| Refresh token | 7 days | HTTP-only cookie | Obtain new access tokens silently |

**Why not longer-lived access tokens?**  
A 15-minute lifetime limits the damage if a token is intercepted. The refresh token stored in an HTTP-only cookie is not accessible to JavaScript and is protected from XSS.

---

## 2. Login Flow

```
1. POST /api/v1/auth/login
   Body: { email, password }

2. Server:
   a. Find user by email
   b. Verify password against Argon2id hash
   c. If failedLoginCount >= maxFailedLogins AND lockedUntil > now → 401 Locked
   d. If password wrong: increment failedLoginCount → 401
   e. If correct: reset failedLoginCount = 0; update lastLoginAt
   f. Load user's roles and permissions
   g. Generate access token (JWT, 15min, RS256 or HS256)
   h. Generate refresh token (random 256-bit, stored hashed in DB)
   i. Write audit log: AUTH_LOGIN

3. Response:
   Set-Cookie: refreshToken=<value>; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/refresh
   Body: {
     accessToken: "...",
     user: { id, email, firstName, lastName, roles, permissions, assignedBranchIds }
   }
```

---

## 3. Token Refresh Flow

```
1. POST /api/v1/auth/refresh
   Cookie: refreshToken=<value>

2. Server:
   a. Find refresh token in DB by hashed value
   b. Check: not revoked, not expired, user still active
   c. Revoke old refresh token (revokedAt = now)
   d. Issue new access token (15min)
   e. Issue new refresh token (7 days) — ROTATION
   f. Update DB: insert new refresh token

3. Response:
   Set-Cookie: (new refreshToken)
   Body: { accessToken: "..." }
```

**Token rotation** means every refresh call invalidates the previous refresh token. If a stolen token is used, the legitimate user's next refresh will fail and they will be forced to log in again.

---

## 4. Logout Flow

```
1. POST /api/v1/auth/logout
   Cookie: refreshToken=<value>

2. Server:
   a. Find refresh token in DB
   b. Set revokedAt = now
   c. Clear the cookie
   d. Write audit log: AUTH_LOGOUT

3. All subsequent requests with the old refresh token return 401.
```

---

## 5. Password Reset Flow

```
1. POST /api/v1/auth/forgot-password
   Body: { email }
   → Always returns 200 (even if email not found, to prevent enumeration)
   → If user exists: generate 6-hour token; store hashed in DB; email link

2. User clicks link: GET /reset-password?token=<plaintext>
   → Frontend presents new password form

3. POST /api/v1/auth/reset-password
   Body: { token, newPassword }
   → Validate token (not expired, not used)
   → Hash new password with Argon2id
   → Mark token used
   → Revoke all existing refresh tokens for this user
   → Write audit log: AUTH_PASSWORD_RESET
```

---

## 6. Access Token Payload (JWT Claims)

```json
{
  "sub": "user_id",
  "email": "john@example.com",
  "firstName": "John",
  "lastName": "Mensah",
  "roles": ["MANAGER", "CASHIER"],
  "permissions": ["sales:create", "sales:read", "inventory:read", ...],
  "assignedBranchIds": ["branch_id_1"],
  "isGlobalScope": false,
  "iat": 1734350000,
  "exp": 1734350900
}
```

Permissions are embedded in the token so the backend guards do not need a DB query on every request.  
When a user's roles or permissions change, their current access token remains valid until it expires (max 15 minutes). Refresh produces a new token with updated permissions.

---

## 7. Guard Execution Order

```
Request arrives at NestJS
  │
  ├─ [1] JwtAuthGuard
  │    └─ Verify signature; check expiry
  │    └─ 401 if invalid or expired
  │
  ├─ [2] RbacGuard
  │    └─ Check required permission string from @RequirePermission()
  │    └─ Check user.isActive = true
  │    └─ 403 if permission not held
  │
  └─ [3] BranchScopeGuard (on scoped endpoints)
       └─ Check entity's branchId is in user.assignedBranchIds
       └─ Skip check if user.isGlobalScope = true
       └─ 403 if branch not assigned
```

---

## 8. Security Hardening

| Threat | Mitigation |
|--------|-----------|
| Brute-force login | Rate limiting on `/auth/login` (max 10 req/min per IP via NestJS Throttler); account lockout after N failures |
| Token theft (XSS) | Refresh token in HttpOnly cookie; access token in memory only (never localStorage) |
| CSRF on cookie | SameSite=Strict cookie; explicit Origin header validation |
| Token replay | Refresh token rotation: each use invalidates the previous token |
| Privilege escalation | Permissions enforced server-side; client token is read-only by server |
| Session after deactivation | isActive check in every refresh; deactivated user cannot refresh |
| Timing attacks on login | Use constant-time comparison for password verification (Argon2id handles this) |
| Password exposure | Argon2id hash; never log passwords; never return hash in API |

---

## 9. Frontend Auth Flow

```
App loads
  ├─ Call POST /auth/refresh (uses cookie silently)
  │    ├─ Success: store accessToken in memory; set user in auth store
  │    └─ Fail (401): redirect to /login
  │
User accesses protected route
  ├─ AuthGuard checks: auth store has user and token
  │    └─ No: redirect to /login with returnUrl
  │
API request made
  ├─ Axios interceptor adds: Authorization: Bearer <accessToken>
  │
  ├─ If 401 response (token expired):
  │    ├─ Call POST /auth/refresh
  │    │    ├─ Success: retry original request with new token
  │    │    └─ Fail: clear auth store; redirect to /login
  │
  └─ If 403 response:
       └─ Show "Access denied" message; do not redirect
```
