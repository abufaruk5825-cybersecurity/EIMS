import {
  Controller,
  Post,
  Get,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  Version,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiOkResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
} from './dto/change-password.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/require-permission.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { Throttle } from '@nestjs/throttler';

const REFRESH_COOKIE = 'eims_refresh';
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function setRefreshCookie(res: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=${REFRESH_MAX_AGE}${secure}`,
  );
}

function clearRefreshCookie(res: Response): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=0${secure}`,
  );
}

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  @Version('1')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Log in and receive tokens' })
  @ApiOkResponse({ description: 'Returns access token and user profile' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, req.ip);
    setRefreshCookie(res, result.refreshToken);
    // Security: refresh token stays strictly in HttpOnly cookie, never in JSON body
    const { refreshToken: _refreshToken, ...safeResponse } = result;
    void _refreshToken;
    return safeResponse;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Rotate refresh token and get new access token' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = readCookie(req, REFRESH_COOKIE);
    if (!token || typeof token !== 'string') {
      clearRefreshCookie(res);
      throw new UnauthorizedException('Refresh token is required');
    }
    try {
      const result = await this.authService.refresh(token, req.ip);
      setRefreshCookie(res, result.refreshToken);
      const { refreshToken: _refreshToken, ...safeResponse } = result;
      void _refreshToken;
      return safeResponse;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        clearRefreshCookie(res);
      }
      throw err;
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke refresh token' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentUser() user: UserPayload,
  ) {
    const token = readCookie(req, REFRESH_COOKIE) || '';
    clearRefreshCookie(res);
    return this.authService.logout(token, user);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile' })
  async getProfile(@CurrentUser() user: UserPayload) {
    return this.authService.getProfile(user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change own password' })
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: UserPayload,
    @Req() req: Request,
  ) {
    return this.authService.changePassword(user.sub, dto, req.ip);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Anti-enumeration placeholder (self-service email reset deferred to Release 2)',
  })
  async forgotPassword(@Body() _dto: ForgotPasswordDto) {
    // Always return 200 to prevent user enumeration.
    // Self-service email reset tokens & delivery are deferred to Release 2.
    return { message: 'If that email exists, a reset link has been sent' };
  }
}
