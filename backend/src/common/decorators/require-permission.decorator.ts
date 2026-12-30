import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'required_permission';
export const ANY_PERMISSION_KEY = 'required_any_permissions';

export const RequirePermission = (permission: string) =>
  SetMetadata(PERMISSION_KEY, permission);

export const RequireAnyPermission = (...permissions: string[]) =>
  SetMetadata(ANY_PERMISSION_KEY, permissions);

export const Public = () => SetMetadata('isPublic', true);
