import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSION_KEY,
  ANY_PERMISSION_KEY,
} from '../decorators/require-permission.decorator';
import { UserPayload } from '../types/user-payload.type';
import { Request } from 'express';

@Injectable()
export class RbacGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermission = this.reflector.getAllAndOverride<string>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const rawAnyPermissions = this.reflector.getAllAndOverride<unknown>(
      ANY_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredAnyPermissions = Array.isArray(rawAnyPermissions)
      ? rawAnyPermissions.filter((p): p is string => typeof p === 'string')
      : undefined;

    // No permission required — allow through
    if (
      !requiredPermission &&
      (!requiredAnyPermissions || requiredAnyPermissions.length === 0)
    ) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user: UserPayload }>();

    const user = request.user;
    if (!user) throw new ForbiddenException('Not authenticated');

    const perms = user.permissions ?? [];
    if (requiredPermission && !perms.includes(requiredPermission)) {
      throw new ForbiddenException(
        `Missing permission: ${requiredPermission}`,
      );
    }

    if (
      requiredAnyPermissions &&
      requiredAnyPermissions.length > 0 &&
      !perms.includes('*') &&
      !requiredAnyPermissions.some((p) => perms.includes(p))
    ) {
      throw new ForbiddenException(
        `Missing permission: ${requiredAnyPermissions.join(' or ')}`,
      );
    }

    return true;
  }
}
