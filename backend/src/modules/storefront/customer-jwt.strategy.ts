import { createParamDecorator, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard, PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

export interface CustomerPayload {
  sub: string; // CustomerAccount.id
  customerId: string; // Customer.id
  email: string;
  firstName: string;
  lastName: string;
  aud: 'eims-customer';
  typ: 'customer';
}

@Injectable()
export class CustomerJwtStrategy extends PassportStrategy(Strategy, 'customer-jwt') {
  constructor(config: ConfigService) {
    const secret = config.get<string>('app.customerJwt.accessSecret');
    if (!secret) {
      throw new Error('CUSTOMER_JWT_ACCESS_SECRET (or JWT_ACCESS_SECRET) is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  validate(payload: CustomerPayload): CustomerPayload {
    if (!payload?.sub || payload.aud !== 'eims-customer' || payload.typ !== 'customer') {
      throw new UnauthorizedException('Invalid customer token');
    }
    return payload;
  }
}

@Injectable()
export class CustomerJwtAuthGuard extends AuthGuard('customer-jwt') {
  handleRequest<T>(err: Error, user: T): T {
    if (err || !user) {
      throw err || new UnauthorizedException('Customer authentication required');
    }
    return user;
  }
}

export const CurrentCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CustomerPayload => {
    const req = ctx.switchToHttp().getRequest<{ user: CustomerPayload }>();
    return req.user;
  },
);
