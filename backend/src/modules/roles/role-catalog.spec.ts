import { ROLE_CATALOG } from './role-catalog';

describe('ROLE_CATALOG branch/warehouse read permissions', () => {
  const operationalRoles = [
    'BUSINESS_OWNER',
    'BRANCH_MANAGER',
    'INVENTORY_CONTROLLER',
    'PURCHASING_OFFICER',
    'CASHIER',
    'WHOLESALE_REP',
    'TECHNICIAN',
    'SERVICE_DESK',
    'ACCOUNTANT',
    'AUDITOR',
  ];

  it('grants branches:read to operational non-admin roles', () => {
    for (const role of operationalRoles) {
      expect(ROLE_CATALOG[role]).toContain('branches:read');
    }
  });

  it('keeps branches:create and branches:edit restricted from non-admin roles', () => {
    for (const role of operationalRoles) {
      expect(ROLE_CATALOG[role]).not.toContain('branches:create');
      expect(ROLE_CATALOG[role]).not.toContain('branches:edit');
    }
    expect(ROLE_CATALOG.ADMIN).toContain('*');
  });

  it('keeps AUDITOR strictly read-only (no purchasing:pay or write/mutate permissions)', () => {
    const auditorPerms = ROLE_CATALOG.AUDITOR;
    expect(auditorPerms).not.toContain('purchasing:pay');
    expect(auditorPerms).not.toContain('*');

    const writeVerbPattern =
      /:(create|edit|update|delete|archive|approve|reject|void|return|pay|invoice|adjust|count|transfer|write-off|diagnose|parts|status|close|manage|verify-payment|refund|publish|credit|credit-approve|assign-roles|discount-override|price-override)$/;

    for (const perm of auditorPerms) {
      expect(perm).not.toMatch(writeVerbPattern);
    }

    // Legitimate read-only capabilities remain intact
    expect(auditorPerms).toEqual(
      expect.arrayContaining([
        'branches:read',
        'products:read',
        'customers:read',
        'suppliers:read',
        'inventory:read',
        'purchasing:read',
        'sales:read',
        'wholesale:read',
        'repair:read',
        'reports:read',
        'reports:audit',
        'online-orders:read',
      ]),
    );
  });
});
