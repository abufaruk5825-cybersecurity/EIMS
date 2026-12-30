import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public, RequirePermission } from '../../common/decorators/require-permission.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PRODUCT_IMAGE_MAX_BYTES, UploadedImageFile } from '../products/product-image.util';
import { GUEST_CART_COOKIE, readCookieFromReq } from './customer-auth.controller';
import { CurrentCustomer, CustomerJwtAuthGuard, CustomerPayload } from './customer-jwt.strategy';
import {
  CancelOnlineOrderDto,
  CartItemDto,
  CheckoutDto,
  CreateOnlineRefundDto,
  InitiateChapaPaymentDto,
  UpdateOnlineOrderStatusDto,
  VerifyOnlinePaymentDto,
} from './dto/store-orders.dto';
import { StoreCartService } from './store-cart.service';
import { StoreOrdersService } from './store-orders.service';

function setGuestCartCookie(res: Response, token: string): void {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${GUEST_CART_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/api/v1/store; Max-Age=${14 * 24 * 60 * 60}${secure}`,
  );
}

// ── Public / Customer Cart Controller ───────────────────────────────────────
@ApiTags('storefront-cart')
@Public()
@Controller({ path: 'store/cart', version: '1' })
export class StoreCartController {
  constructor(
    private readonly cartService: StoreCartService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private extractOptionalCustomerId(req: Request): string | undefined {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return undefined;
    const token = auth.slice(7).trim();
    if (!token) return undefined;
    const secret = this.config.get<string>('app.customerJwt.accessSecret');
    if (!secret) return undefined;
    try {
      const payload = this.jwt.verify<CustomerPayload>(token, { secret });
      if (payload?.sub && payload.aud === 'eims-customer' && payload.typ === 'customer') {
        return payload.sub;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  @Get()
  getCart(@Req() req: Request) {
    return this.cartService.getCart(
      this.extractOptionalCustomerId(req),
      readCookieFromReq(req, GUEST_CART_COOKIE),
    );
  }

  @Post('items')
  async upsertItem(
    @Body() dto: CartItemDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const customerId = this.extractOptionalCustomerId(req);
    const guest = readCookieFromReq(req, GUEST_CART_COOKIE);
    const { cart, newGuestToken } = await this.cartService.addOrUpdateItem(
      dto.variantId,
      dto.quantity,
      customerId,
      guest,
    );
    if (newGuestToken) setGuestCartCookie(res, newGuestToken);
    return cart;
  }

  @Delete('items/:variantId')
  removeItem(@Param('variantId') variantId: string, @Req() req: Request) {
    return this.cartService.removeItem(
      variantId,
      this.extractOptionalCustomerId(req),
      readCookieFromReq(req, GUEST_CART_COOKIE),
    );
  }

  @Delete()
  clear(@Req() req: Request) {
    return this.cartService.clearCart(
      this.extractOptionalCustomerId(req),
      readCookieFromReq(req, GUEST_CART_COOKIE),
    );
  }
}

// ── Public / Customer Orders & Payments Controller ──────────────────────────
@ApiTags('storefront-orders')
@Public()
@Controller({ path: 'store/orders', version: '1' })
export class StoreOrdersController {
  constructor(private readonly ordersService: StoreOrdersService) {}

  @Post('checkout')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Guest or customer checkout with atomic online stock reservation' })
  checkout(
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey: string,
    @Req() req: Request,
  ) {
    const guest = readCookieFromReq(req, GUEST_CART_COOKIE);
    return this.ordersService.checkout(dto, idempotencyKey, undefined, guest);
  }

  @Post('customer/checkout')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Authenticated customer checkout linked to CustomerAccount' })
  customerCheckout(
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey: string,
    @CurrentCustomer() customer: CustomerPayload,
    @Req() req: Request,
  ) {
    const guest = readCookieFromReq(req, GUEST_CART_COOKIE);
    return this.ordersService.checkout(dto, idempotencyKey, customer.sub, guest);
  }

  @Get('track')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Public order tracking by orderNumber + trackingCode' })
  track(@Query('orderNumber') orderNumber: string, @Query('trackingCode') trackingCode: string) {
    if (!orderNumber || !trackingCode) {
      throw new BadRequestException('orderNumber and trackingCode are required');
    }
    return this.ordersService.trackOrder(orderNumber, trackingCode);
  }

  @Get('my')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  listMine(@CurrentCustomer() customer: CustomerPayload) {
    return this.ordersService.listCustomerOrders(customer.sub);
  }

  @Get('my/:orderNumber')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  getMine(
    @CurrentCustomer() customer: CustomerPayload,
    @Param('orderNumber') orderNumber: string,
  ) {
    return this.ordersService.getCustomerOrder(customer.sub, orderNumber);
  }

  @Post('my/:orderNumber/cancel')
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  cancelMine(
    @CurrentCustomer() customer: CustomerPayload,
    @Param('orderNumber') orderNumber: string,
    @Body() dto: CancelOnlineOrderDto,
  ) {
    return this.ordersService.customerCancelOrder(customer.sub, orderNumber, dto.reason);
  }

  @Post('my/:orderNumber/bank-proof')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseGuards(CustomerJwtAuthGuard)
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1 } }))
  uploadMyBankProof(
    @CurrentCustomer() customer: CustomerPayload,
    @Param('orderNumber') orderNumber: string,
    @UploadedFile() file: UploadedImageFile,
  ) {
    return this.ordersService.uploadBankProof(orderNumber, undefined, customer.sub, file);
  }

  @Post(':orderNumber/bank-proof')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1 } }))
  uploadBankProof(
    @Param('orderNumber') orderNumber: string,
    @Query('trackingCode') trackingCode: string,
    @UploadedFile() file: UploadedImageFile,
  ) {
    return this.ordersService.uploadBankProof(orderNumber, trackingCode, undefined, file);
  }

  @Post('payments/chapa/initiate')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  initiateChapa(@Body() dto: InitiateChapaPaymentDto) {
    return this.ordersService.initiateChapaPayment(dto.orderNumber, dto.trackingCode);
  }

  @Post('payments/chapa/webhook')
  @HttpCode(HttpStatus.OK)
  chapaWebhook(
    @Req() req: Request,
    @Headers('chapa-signature') chapaSig: string | undefined,
    @Headers('x-chapa-signature') xChapaSig: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    const rawReq = req as Request & { rawBody?: Buffer };
    if (!rawReq.rawBody || !Buffer.isBuffer(rawReq.rawBody) || rawReq.rawBody.length === 0) {
      throw new BadRequestException('Original raw request body is required for webhook signature verification');
    }
    const rawBody = rawReq.rawBody.toString('utf8');
    return this.ordersService.handleChapaWebhook(rawBody, chapaSig || xChapaSig, payload ?? {});
  }
}

// ── Staff Admin Online Orders Controller (Staff JWT + RBAC) ─────────────────
@ApiTags('online-orders-admin')
@ApiBearerAuth()
@Controller({ path: 'online-orders', version: '1' })
export class OnlineOrdersAdminController {
  constructor(private readonly ordersService: StoreOrdersService) {}

  @Get()
  @RequirePermission('online-orders:read')
  list(
    @Query('status') status?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ordersService.adminListOrders({
      status,
      paymentStatus,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Get(':id')
  @RequirePermission('online-orders:read')
  detail(@Param('id') id: string) {
    return this.ordersService.adminGetOrder(id);
  }

  @Get(':id/payments/:paymentId/receipt')
  @RequirePermission('online-orders:verify-payment')
  async downloadReceipt(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
  ) {
    const filePath = await this.ordersService.adminGetReceiptFilePath(id, paymentId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  }

  @Post(':id/verify-payment')
  @RequirePermission('online-orders:verify-payment')
  verifyPayment(
    @Param('id') id: string,
    @Body() dto: VerifyOnlinePaymentDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.ordersService.adminVerifyPayment(id, dto, actor);
  }

  @Patch(':id/status')
  @RequirePermission('online-orders:manage')
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOnlineOrderStatusDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.ordersService.adminUpdateStatus(id, dto, actor);
  }

  @Post(':id/refund')
  @RequirePermission('online-orders:refund')
  refund(
    @Param('id') id: string,
    @Body() dto: CreateOnlineRefundDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.ordersService.adminCreateRefund(id, dto, actor);
  }
}
