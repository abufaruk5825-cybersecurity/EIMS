import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../decorators/require-permission.decorator';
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

    // No permission required — allow through
    if (!requiredPermission) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user: UserPayload }>();

    const user = request.user;
    if (!user) throw new ForbiddenException('Not authenticated');
    if (!user.permissions.includes(requiredPermission)) {
      throw new ForbiddenException(
        `Missing permission: ${requiredPermission}`,
      );
    }

    return true;
  }
}
