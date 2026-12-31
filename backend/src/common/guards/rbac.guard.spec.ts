import { Reflector } from '@nestjs/core';
import { ForbiddenException } from '@nestjs/common';
import { RbacGuard } from './rbac.guard';
import {
  PERMISSION_KEY,
  ANY_PERMISSION_KEY,
} from '../decorators/require-permission.decorator';
import { UserPayload } from '../types/user-payload.type';

const makeCtx = (user: UserPayload | undefined) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => undefined,
    getClass: () => undefined,
  }) as never;

const adminUser = {
  sub: 'u1',
  email: 'a@eims.local',
  firstName: 'A',
  lastName: 'B',
  roles: ['ADMIN'],
  permissions: ['sales:create', 'users:read'],
  assignedBranchIds: [],
  isGlobalScope: true,
} as UserPayload;

const cashierUser = {
  ...adminUser,
  roles: ['CASHIER'],
  permissions: ['sales:create'],
  isGlobalScope: false,
} as UserPayload;

describe('RbacGuard', () => {
  let guard: RbacGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RbacGuard(reflector as unknown as Reflector);
  });

  it('allows when no permission is required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(makeCtx(adminUser))).toBe(true);
  });

  it('allows when the user holds the required permission', () => {
    reflector.getAllAndOverride.mockReturnValue('sales:create');
    expect(guard.canActivate(makeCtx(cashierUser))).toBe(true);
  });

  it('denies when the user lacks the required permission', () => {
    reflector.getAllAndOverride.mockReturnValue('users:read');
    expect(() => guard.canActivate(makeCtx(cashierUser))).toThrow(
      ForbiddenException,
    );
  });

  it('denies when there is no authenticated user', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === PERMISSION_KEY ? 'users:read' : undefined,
    );
    expect(() => guard.canActivate(makeCtx(undefined))).toThrow(
      ForbiddenException,
    );
  });

  it('supports RequireAnyPermission — allows when user has any listed permission or wildcard', () => {
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === ANY_PERMISSION_KEY ? ['products:create', 'products:edit'] : undefined,
    );
    const editor = {
      ...cashierUser,
      permissions: ['products:edit'],
    };
    const wildcard = {
      ...adminUser,
      permissions: ['*'],
    };
    expect(guard.canActivate(makeCtx(editor))).toBe(true);
    expect(guard.canActivate(makeCtx(wildcard))).toBe(true);
    expect(() => guard.canActivate(makeCtx(cashierUser))).toThrow(
      ForbiddenException,
    );
  });
});
