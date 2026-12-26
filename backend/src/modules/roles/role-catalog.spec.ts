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
});
