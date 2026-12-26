import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/require-permission.decorator';
import {
  CurrentCustomer,
  CustomerJwtAuthGuard,
  CustomerPayload,
} from './customer-jwt.strategy';
import { CustomerAuthService } from './customer-auth.service';
import {
  CreateCustomerAddressDto,
  CustomerLoginDto,
  CustomerRegisterDto,
  UpdateCustomerAddressDto,
  UpdateCustomerProfileDto,
} from './dto/customer-auth.dto';

export const CUSTOMER_REFRESH_COOKIE = 'eims_customer_refresh';
export const GUEST_CART_COOKIE = 'eims_cart';
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

export function readCookieFromReq(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function setCustomerRefreshCookie(res: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${CUSTOMER_REFRESH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/api/v1/store/auth; Max-Age=${REFRESH_MAX_AGE}${secure}`,
  );
}

function clearCustomerRefreshCookie(res: Response): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${CUSTOMER_REFRESH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/v1/store/auth; Max-Age=0${secure}`,
  );
}

@ApiTags('storefront-auth')
@Public() // Bypasses internal STAFF JwtAuthGuard + RbacGuard; customer-private routes apply CustomerJwtAuthGuard
@Controller({ path: 'store/auth', version: '1' })
export class CustomerAuthController {
  constructor(private readonly authService: CustomerAuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Register a new Online Store customer account' })
  async register(
    @Body() dto: CustomerRegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const guestCart = readCookieFromReq(req, GUEST_CART_COOKIE);
    const result = await this.authService.register(dto, req.ip, guestCart);
    setCustomerRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, customer: result.customer };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Sign in as an Online Store customer' })
  async login(
    @Body() dto: CustomerLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const guestCart = readCookieFromReq(req, GUEST_CART_COOKIE);
    const result = await this.authService.login(dto, req.ip, guestCart);
    setCustomerRefreshCookie(res, result.refreshToken);
    return { accessToken: result.accessToken, customer: result.customer };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Rotate customer refresh cookie and return new access token' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = readCookieFromReq(req, CUSTOMER_REFRESH_COOKIE);
    if (!token) {
      clearCustomerRefreshCookie(res);
      throw new UnauthorizedException('Customer refresh token required');
    }
    try {
      const result = await this.authService.refresh(token, req.ip);
      setCustomerRefreshCookie(res, result.refreshToken);
      return { accessToken: result.accessToken, customer: result.customer };
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        clearCustomerRefreshCookie(res);
      }
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign out customer and revoke refresh cookie' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readCookieFromReq(req, CUSTOMER_REFRESH_COOKIE) ?? '';
    clearCustomerRefreshCookie(res);
    return this.authService.logout(token);
  }

  @Get('me')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated customer profile' })
  me(@CurrentCustomer() customer: CustomerPayload) {
    return this.authService.getProfile(customer.sub);
  }

  @Patch('me')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update authenticated customer profile' })
  updateMe(
    @CurrentCustomer() customer: CustomerPayload,
    @Body() dto: UpdateCustomerProfileDto,
  ) {
    return this.authService.updateProfile(customer.sub, dto);
  }

  @Get('addresses')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  listAddresses(@CurrentCustomer() customer: CustomerPayload) {
    return this.authService.listAddresses(customer.sub);
  }

  @Post('addresses')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  createAddress(
    @CurrentCustomer() customer: CustomerPayload,
    @Body() dto: CreateCustomerAddressDto,
  ) {
    return this.authService.createAddress(customer.sub, dto);
  }

  @Patch('addresses/:id')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  updateAddress(
    @CurrentCustomer() customer: CustomerPayload,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerAddressDto,
  ) {
    return this.authService.updateAddress(customer.sub, id, dto);
  }

  @Delete('addresses/:id')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  deleteAddress(
    @CurrentCustomer() customer: CustomerPayload,
    @Param('id') id: string,
  ) {
    return this.authService.deleteAddress(customer.sub, id);
  }
}
