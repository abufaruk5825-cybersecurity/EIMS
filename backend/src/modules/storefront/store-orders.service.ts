import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { buildMeta } from '../../common/dto/pagination.dto';
import { resolveOnlineEtbPrice } from '../../common/utils/currency.util';
import {
  applyStockDelta,
  availableToSellForUpdate,
  nextRef,
} from '../../common/utils/sequence.util';
import {
  detectImageExtensionFromMagic,
  PRODUCT_IMAGE_MAX_BYTES,
  UploadedImageFile,
} from '../products/product-image.util';
import {
  CheckoutDto,
  CreateOnlineRefundDto,
  UpdateOnlineOrderStatusDto,
  VerifyOnlinePaymentDto,
} from './dto/store-orders.dto';
import {
  assertOnlineStoreEnabled,
  isOnlineStoreEnabledValue,
} from './store-enabled.util';

const CHAPA_TIMEOUT_MS = 10_000;

export const PRIVATE_RECEIPT_DIR = path.resolve(
  process.cwd(),
  'uploads',
  'private-receipts',
);

const ALLOWED_ORDER_TRANSITIONS: Record<string, string[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  PENDING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_PICKUP: ['DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

@Injectable()
export class StoreOrdersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StoreOrdersService.name);
  private expiryTimer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    // Periodic reservation expiry sweeper (every 5 minutes); unref so Node exits cleanly
    if (this.config.get<string>('app.nodeEnv') !== 'test') {
      this.expiryTimer = setInterval(() => {
        void this.expireStaleReservations().catch((err) =>
          this.logger.warn(`Reservation expiry check failed: ${err?.message ?? err}`),
        );
      }, 5 * 60 * 1000);
      this.expiryTimer.unref?.();
    }
  }

  onModuleDestroy() {
    if (this.expiryTimer) clearInterval(this.expiryTimer);
  }

  private hashToken(plain: string): string {
    return createHash('sha256').update(plain).digest('hex');
  }

  private async getFulfillmentWarehouse() {
    const wh = await this.prisma.warehouse.findFirst({
      where: { isActive: true, isOnlineFulfillment: true },
      include: { branch: { select: { id: true, name: true } } },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    if (!wh) {
      throw new ServiceUnavailableException(
        'Online fulfillment warehouse is not configured yet. Please designate a warehouse in Settings.',
      );
    }
    return wh;
  }

  private async fetchChapaJson<T>(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
    let res: globalThis.Response;
    try {
      res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(CHAPA_TIMEOUT_MS),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new ServiceUnavailableException('Chapa payment gateway request timed out');
      }
      throw new ServiceUnavailableException('Unable to reach Chapa payment gateway');
    }

    let rawText = '';
    try {
      rawText = await res.text();
    } catch {
      throw new ServiceUnavailableException('Failed to read Chapa payment gateway response');
    }

    try {
      const parsed = JSON.parse(rawText) as T;
      return { ok: res.ok, status: res.status, data: parsed };
    } catch {
      throw new ServiceUnavailableException('Chapa payment gateway returned an invalid non-JSON response');
    }
  }

  private async getOnlineSettings() {
    let rows: Array<{ key: string; value: string }>;
    try {
      rows = await this.prisma.setting.findMany({
        where: {
          key: {
            in: [
              'onlineStoreEnabled',
              'onlineCurrency',
              'onlineDefaultDeliveryFee',
              'onlineReservationMinutes',
              'onlineBankTransferExpiryHours',
            ],
          },
        },
      });
    } catch {
      throw new ServiceUnavailableException('The Online Store is currently disabled and unavailable.');
    }
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const configuredCurrency = (map.get('onlineCurrency') || 'ETB').trim().toUpperCase();
    if (configuredCurrency !== 'ETB') {
      throw new ServiceUnavailableException(
        `Online Store is strictly ETB-only (configured onlineCurrency="${configuredCurrency}" is not permitted).`,
      );
    }
    return {
      enabled: isOnlineStoreEnabledValue(map.get('onlineStoreEnabled')),
      currency: 'ETB' as const,
      defaultDeliveryFee: new Decimal(map.get('onlineDefaultDeliveryFee') || '0'),
      reservationMinutes: Math.max(5, Number(map.get('onlineReservationMinutes') || 30)),
      bankTransferExpiryHours: Math.max(1, Number(map.get('onlineBankTransferExpiryHours') || 24)),
    };
  }

  // ── Checkout (atomic, idempotent, race-safe stock reservation) ───────────
  async checkout(
    dto: CheckoutDto,
    idempotencyKey: string,
    customerAccountId?: string,
    guestCartToken?: string,
  ) {
    const key = (idempotencyKey || '').trim();
    if (key.length < 8 || key.length > 128) {
      throw new BadRequestException('A valid Idempotency-Key header is required');
    }

    // Idempotency replay: return existing order cleanly without double-reserving
    const existing = await this.prisma.onlineOrder.findUnique({
      where: { idempotencyKey: key },
      include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } }, payments: true },
    });
    if (existing) {
      return existing;
    }

    const settings = await this.getOnlineSettings();
    if (!settings.enabled) {
      throw new ServiceUnavailableException('The Online Store is currently paused for maintenance');
    }

    if (dto.deliveryMethod === 'DELIVERY' && !dto.shippingAddress) {
      throw new BadRequestException('Shipping address is required for delivery orders');
    }

    const warehouse = await this.getFulfillmentWarehouse();

    // Resolve cart lines (either explicit items or persisted server cart)
    let rawLines: Array<{ variantId: string; quantity: Decimal }> = [];
    let cartIdToClear: string | null = null;

    if (dto.items && dto.items.length > 0) {
      rawLines = dto.items.map((i) => ({
        variantId: i.variantId,
        quantity: new Decimal(i.quantity),
      }));
    } else {
      const cart = customerAccountId
        ? await this.prisma.onlineCart.findUnique({
            where: { customerAccountId },
            include: { items: true },
          })
        : guestCartToken
          ? await this.prisma.onlineCart.findUnique({
              where: { guestTokenHash: this.hashToken(guestCartToken) },
              include: { items: true },
            })
          : null;
      if (!cart || cart.items.length === 0) {
        throw new BadRequestException('Your shopping cart is empty');
      }
      cartIdToClear = cart.id;
      rawLines = cart.items.map((i) => ({
        variantId: i.variantId,
        quantity: new Decimal(String(i.quantity)),
      }));
    }

    // Collapse duplicate variantIds and sort to avoid deadlocks on row locks
    const qtyByVariant = new Map<string, Decimal>();
    for (const line of rawLines) {
      if (line.quantity.lte(0) || !line.quantity.isInteger()) {
        throw new BadRequestException('Item quantities must be positive whole numbers');
      }
      qtyByVariant.set(
        line.variantId,
        (qtyByVariant.get(line.variantId) ?? new Decimal(0)).plus(line.quantity),
      );
    }
    const sortedVariantIds = [...qtyByVariant.keys()].sort();

    // Load authoritative product/variant prices from DB (never trust client totals)
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: sortedVariantIds }, isActive: true, isPublishedOnline: true },
      include: {
        product: { select: { name: true, imageUrl: true, isActive: true, isPublished: true } },
      },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));
    for (const vid of sortedVariantIds) {
      const v = variantMap.get(vid);
      if (!v || !v.product.isActive || !v.product.isPublished) {
        throw new BadRequestException(`Variant ${vid} is no longer available online`);
      }
    }

    // Resolve Customer record
    let customerId: string;
    let actorEmail = dto.guestEmail?.trim().toLowerCase() || 'guest@online.local';
    if (customerAccountId) {
      const account = await this.prisma.customerAccount.findUnique({
        where: { id: customerAccountId },
      });
      if (!account || !account.isActive) {
        throw new BadRequestException('Customer account is inactive');
      }
      customerId = account.customerId;
      actorEmail = account.email;
    } else {
      const name = dto.guestName?.trim() || dto.shippingAddress?.recipientName?.trim();
      const phone = dto.guestPhone?.trim() || dto.shippingAddress?.phone?.trim();
      if (!name || !phone) {
        throw new BadRequestException('Full name and phone number are required for guest checkout');
      }
      const createdCust = await this.prisma.customer.create({
        data: {
          name,
          phone,
          email: dto.guestEmail?.trim().toLowerCase() || null,
          address: dto.shippingAddress?.streetAddress || null,
          type: 'RETAIL',
          priceTier: 'RETAIL',
        },
      });
      customerId = createdCust.id;
    }

    const orderStatus =
      dto.paymentMethod === 'CASH_ON_DELIVERY'
        ? 'PENDING_CONFIRMATION'
        : 'PENDING_PAYMENT';
    const paymentStatus =
      dto.paymentMethod === 'BANK_TRANSFER'
        ? 'AWAITING_VERIFICATION'
        : 'UNPAID';
    const reservationExpiresAt =
      dto.paymentMethod === 'CHAPA' || dto.paymentMethod === 'TELEBIRR'
        ? new Date(Date.now() + settings.reservationMinutes * 60 * 1000)
        : dto.paymentMethod === 'BANK_TRANSFER'
          ? new Date(Date.now() + settings.bankTransferExpiryHours * 60 * 60 * 1000)
          : null;

    const shippingFee =
      dto.deliveryMethod === 'DELIVERY' ? settings.defaultDeliveryFee : new Decimal(0);

    const created = await this.prisma.$transaction(
      async (tx) => {
        const orderNumber = await nextRef(tx as never, 'seq_online_order', 'ONL');
        const trackingCode = randomBytes(6).toString('hex').toUpperCase();

        let subtotal = new Decimal(0);
        const orderItemsData: Array<{
          variantId: string;
          productNameSnapshot: string;
          skuSnapshot: string;
          attributesSnapshot: unknown;
          imageUrlSnapshot: string | null;
          quantity: string;
          unitPriceSnapshot: string;
          lineTotal: string;
        }> = [];

        for (const vid of sortedVariantIds) {
          const variant = variantMap.get(vid)!;
          const qty = qtyByVariant.get(vid)!;

          // Atomic row-level lock shared across Retail POS, Wholesale, Repair & Online
          const available = await availableToSellForUpdate(tx as never, vid, warehouse.id);
          if (available.lt(qty)) {
            throw new BadRequestException(
              `Insufficient stock for ${variant.product.name} (${variant.sku}): available ${available.toNumber()}, requested ${qty.toNumber()}`,
            );
          }

          const resolvedEtb = resolveOnlineEtbPrice(variant);
          if (!resolvedEtb) {
            throw new BadRequestException(
              `Variant ${variant.sku} cannot be purchased online without an approved ETB price`,
            );
          }
          const unitPrice = resolvedEtb;
          const lineTotal = qty.times(unitPrice);
          subtotal = subtotal.plus(lineTotal);

          orderItemsData.push({
            variantId: vid,
            productNameSnapshot: variant.product.name,
            skuSnapshot: variant.sku,
            attributesSnapshot: variant.attributes,
            imageUrlSnapshot: variant.imageUrl || variant.product.imageUrl || null,
            quantity: qty.toFixed(4),
            unitPriceSnapshot: unitPrice.toFixed(4),
            lineTotal: lineTotal.toFixed(4),
          });
        }

        const total = subtotal.plus(shippingFee);

        const order = await tx.onlineOrder.create({
          data: {
            orderNumber,
            trackingCode,
            customerId,
            customerAccountId: customerAccountId ?? null,
            branchId: warehouse.branchId,
            warehouseId: warehouse.id,
            idempotencyKey: key,
            status: orderStatus,
            paymentStatus,
            paymentMethod: dto.paymentMethod,
            deliveryMethod: dto.deliveryMethod,
            shippingAddressSnapshot: dto.shippingAddress
              ? (dto.shippingAddress as never)
              : undefined,
            subtotal: subtotal.toFixed(4),
            discountTotal: '0.0000',
            shippingFee: shippingFee.toFixed(4),
            taxTotal: '0.0000',
            total: total.toFixed(4),
            currency: settings.currency,
            reservationExpiresAt,
            customerNotes: dto.customerNotes?.trim() || null,
          },
        });

        await tx.onlineOrderItem.createMany({
          data: orderItemsData.map((i) => ({
            orderId: order.id,
            variantId: i.variantId,
            productNameSnapshot: i.productNameSnapshot,
            skuSnapshot: i.skuSnapshot,
            attributesSnapshot: i.attributesSnapshot as never,
            imageUrlSnapshot: i.imageUrlSnapshot,
            quantity: i.quantity,
            unitPriceSnapshot: i.unitPriceSnapshot,
            lineTotal: i.lineTotal,
          })),
        });

        await tx.onlineOrderStatusHistory.create({
          data: {
            orderId: order.id,
            toStatus: orderStatus,
            note: `Order placed via Online Store (${dto.paymentMethod.replace(/_/g, ' ')})`,
            actorType: 'CUSTOMER',
            actorId: customerAccountId ?? null,
          },
        });

        await tx.onlinePayment.create({
          data: {
            orderId: order.id,
            provider: dto.paymentMethod,
            providerTxRef: `${orderNumber}-${randomBytes(4).toString('hex').toUpperCase()}`,
            status: paymentStatus,
            amount: total.toFixed(4),
            currency: settings.currency,
          },
        });

        // Reserve stock exclusively in onlineResvQty
        for (const item of orderItemsData) {
          const qtyNum = Number(item.quantity);
          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: warehouse.id,
              movementType: 'ONLINE_RESERVATION',
              quantity: item.quantity,
              fromState: 'ON_HAND',
              toState: 'RESERVED_FOR_ONLINE',
              sourceType: 'ONLINE_ORDER',
              sourceId: order.id,
              actorId: customerAccountId ?? null,
              actorEmail,
              reasonCode: 'ONLINE_CHECKOUT',
            },
          });
          await applyStockDelta(tx as never, item.variantId, warehouse.id, {
            onlineResvQty: qtyNum,
          });
        }

        if (cartIdToClear) {
          await tx.onlineCartItem.deleteMany({ where: { cartId: cartIdToClear } });
        }

        return tx.onlineOrder.findUniqueOrThrow({
          where: { id: order.id },
          include: {
            items: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
            payments: true,
          },
        });
      },
      { timeout: 30_000 },
    );

    await this.audit.log({
      actor: { id: customerAccountId ?? customerId, email: actorEmail },
      action: 'ONLINE_ORDER_CREATED',
      entityType: 'onlineOrder',
      entityId: created.id,
      afterData: {
        orderNumber: created.orderNumber,
        total: String(created.total),
        paymentMethod: created.paymentMethod,
      },
    });

    return created;
  }

  // ── Customer-facing reads & cancellation ─────────────────────────────────
  async listCustomerOrders(customerAccountId: string) {
    const orders = await this.prisma.onlineOrder.findMany({
      where: { customerAccountId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: true,
        payments: {
          select: {
            id: true,
            provider: true,
            status: true,
            amount: true,
            currency: true,
            bankReceiptPath: true,
            createdAt: true,
          },
        },
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });
    return orders.map((order) => ({
      ...order,
      payments: order.payments.map((p) => ({
        id: p.id,
        provider: p.provider,
        status: p.status,
        amount: p.amount,
        currency: p.currency,
        hasBankReceipt: Boolean(p.bankReceiptPath),
        createdAt: p.createdAt,
      })),
    }));
  }

  async getCustomerOrder(customerAccountId: string, orderNumber: string) {
    const order = await this.prisma.onlineOrder.findFirst({
      where: { customerAccountId, orderNumber },
      include: {
        items: true,
        payments: {
          select: {
            id: true,
            provider: true,
            providerTxRef: true,
            status: true,
            amount: true,
            currency: true,
            bankReceiptPath: true,
            createdAt: true,
          },
        },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        refunds: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return {
      ...order,
      payments: order.payments.map((p) => ({
        ...p,
        hasBankReceipt: Boolean(p.bankReceiptPath),
        bankReceiptPath: undefined,
      })),
    };
  }

  async trackOrder(orderNumber: string, trackingCode: string) {
    const order = await this.prisma.onlineOrder.findFirst({
      where: {
        orderNumber: orderNumber.trim().toUpperCase(),
        trackingCode: trackingCode.trim().toUpperCase(),
      },
      select: {
        orderNumber: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        deliveryMethod: true,
        total: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
        items: {
          select: {
            productNameSnapshot: true,
            skuSnapshot: true,
            quantity: true,
            unitPriceSnapshot: true,
            lineTotal: true,
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, note: true, createdAt: true },
        },
      },
    });
    if (!order) throw new NotFoundException('No order matches that order number and tracking code');
    return order;
  }

  async customerCancelOrder(
    customerAccountId: string,
    orderNumber: string,
    reason?: string,
  ) {
    const order = await this.prisma.onlineOrder.findFirst({
      where: { customerAccountId, orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (!['PENDING_PAYMENT', 'PENDING_CONFIRMATION'].includes(order.status)) {
      throw new BadRequestException(
        'Only orders awaiting payment or confirmation can be cancelled by the customer',
      );
    }
    return this.cancelAndReleaseReservation(
      order.id,
      'CUSTOMER',
      customerAccountId,
      reason || 'Cancelled by customer',
    );
  }

  // ── Bank transfer receipt upload (stored privately, magic-byte checked) ──
  async uploadBankProof(
    orderNumber: string,
    trackingCode: string | undefined,
    customerAccountId: string | undefined,
    file: UploadedImageFile,
  ) {
    const order = await this.prisma.onlineOrder.findFirst({
      where: customerAccountId
        ? { orderNumber, customerAccountId }
        : { orderNumber, trackingCode: (trackingCode || '').trim().toUpperCase() },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentMethod !== 'BANK_TRANSFER') {
      throw new BadRequestException('Bank receipt upload is only available for Bank Transfer orders');
    }
    if (order.paymentStatus === 'PAID') {
      throw new ConflictException('This order is already marked as paid');
    }
    if (['CANCELLED', 'DELIVERED', 'REFUNDED'].includes(order.status)) {
      throw new BadRequestException(`Cannot upload payment proof for a ${order.status} order`);
    }
    if (!file || !file.buffer || file.size <= 0 || file.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new BadRequestException('A valid PNG, JPG, or WEBP receipt image (max 5 MB) is required');
    }
    const detected = detectImageExtensionFromMagic(file.buffer);
    if (!detected) {
      throw new BadRequestException('Receipt file content must be a valid PNG, JPG, or WEBP image');
    }

    fs.mkdirSync(PRIVATE_RECEIPT_DIR, { recursive: true });
    const filename = `${randomUUID()}.${detected}`;
    const dest = path.resolve(PRIVATE_RECEIPT_DIR, filename);
    if (!dest.startsWith(`${PRIVATE_RECEIPT_DIR}${path.sep}`)) {
      throw new BadRequestException('Invalid storage path');
    }
    fs.writeFileSync(dest, file.buffer, { flag: 'wx' });

    const payment = order.payments[0];
    if (!payment) {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      throw new BadRequestException('Payment record missing for order');
    }
    const previousFile = payment.bankReceiptPath;

    await this.prisma.$transaction([
      this.prisma.onlinePayment.update({
        where: { id: payment.id },
        data: { bankReceiptPath: filename, status: 'AWAITING_VERIFICATION' },
      }),
      this.prisma.onlineOrder.update({
        where: { id: order.id },
        data: { paymentStatus: 'AWAITING_VERIFICATION' },
      }),
    ]);

    if (previousFile && previousFile !== filename) {
      const prevPath = path.resolve(PRIVATE_RECEIPT_DIR, previousFile);
      if (prevPath.startsWith(`${PRIVATE_RECEIPT_DIR}${path.sep}`) && fs.existsSync(prevPath)) {
        try { fs.unlinkSync(prevPath); } catch { /* ignore cleanup error */ }
      }
    }

    return { uploaded: true, status: 'AWAITING_VERIFICATION' };
  }

  // ── Chapa Payment Initiation & Verified Webhook ──────────────────────────
  async initiateChapaPayment(orderNumber: string, trackingCode: string) {
    await assertOnlineStoreEnabled(this.prisma);
    const secretKey = this.config.get<string>('app.onlineStore.chapaSecretKey');
    if (!secretKey) {
      throw new ServiceUnavailableException(
        'Chapa payment gateway is not configured on this server (missing CHAPA_SECRET_KEY). Use Bank Transfer or Cash on Delivery, or configure provider keys.',
      );
    }

    const order = await this.prisma.onlineOrder.findFirst({
      where: {
        orderNumber: orderNumber.trim().toUpperCase(),
        trackingCode: trackingCode.trim().toUpperCase(),
      },
      include: { customer: true, payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.paymentStatus === 'PAID') {
      throw new ConflictException('Order is already paid');
    }
    const payment = order.payments[0];
    if (!payment) throw new BadRequestException('Payment record not found');
    if (order.currency !== 'ETB' || payment.currency !== 'ETB') {
      throw new BadRequestException(
        `Chapa online payments are ETB-only (order: ${order.currency}, payment: ${payment.currency})`,
      );
    }

    if (!order.customer.email) {
      throw new BadRequestException(
        'A valid customer email address is required to initialize Chapa payment.',
      );
    }

    const baseUrl = this.config.get<string>('app.onlineStore.chapaBaseUrl') || 'https://api.chapa.co/v1';
    const publicUrl = this.config.get<string>('app.onlineStore.publicUrl') || 'http://localhost:5173';
    const nameParts = order.customer.name.trim().split(/\s+/);

    const { ok: initOk, data } = await this.fetchChapaJson<{
      status?: string;
      data?: { checkout_url?: string };
      message?: string;
    }>(`${baseUrl}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: new Decimal(String(order.total)).toFixed(2),
        currency: order.currency,
        email: order.customer.email,
        first_name: nameParts[0] || 'Customer',
        last_name: nameParts.slice(1).join(' ') || 'Buyer',
        phone_number: order.customer.phone || undefined,
        tx_ref: payment.providerTxRef,
        return_url: `${publicUrl}/order-confirmation/${order.orderNumber}?code=${order.trackingCode}`,
        customization: { title: `EIMS Order ${order.orderNumber}` },
      }),
    });

    if (!initOk || !data?.data?.checkout_url) {
      throw new BadRequestException(data?.message || 'Failed to initialize Chapa payment');
    }

    return { checkoutUrl: data.data.checkout_url, txRef: payment.providerTxRef };
  }

  async handleChapaWebhook(rawBody: string, signatureHeader: string | undefined, payload: Record<string, unknown>) {
    const webhookSecret = this.config.get<string>('app.onlineStore.chapaWebhookSecret');
    const secretKey = this.config.get<string>('app.onlineStore.chapaSecretKey');
    if (!webhookSecret || !secretKey) {
      throw new ServiceUnavailableException('Chapa webhook secrets are not configured');
    }
    if (!rawBody || typeof rawBody !== 'string' || rawBody.trim().length === 0) {
      throw new BadRequestException('Original raw request body is required for webhook signature verification');
    }
    if (!signatureHeader) {
      throw new BadRequestException('Missing webhook signature');
    }

    const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signatureHeader.trim(), 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException('Invalid webhook signature');
    }

    const txRef = String(payload.tx_ref || '');
    const eventId = String(payload.id || payload.reference || txRef);
    if (!txRef) throw new BadRequestException('Missing tx_ref');

    const payment = await this.prisma.onlinePayment.findUnique({
      where: { providerTxRef: txRef },
      include: { order: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status === 'PAID' || payment.providerEventId === eventId) {
      return { ok: true, idempotent: true };
    }

    // Server-to-server verification — never trust webhook payload status alone
    const baseUrl = this.config.get<string>('app.onlineStore.chapaBaseUrl') || 'https://api.chapa.co/v1';
    const { ok: verifyOk, data: verified } = await this.fetchChapaJson<{
      status?: string;
      data?: { status?: string; amount?: string | number; currency?: string; tx_ref?: string };
    }>(`${baseUrl}/transaction/verify/${encodeURIComponent(txRef)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    if (!verifyOk || verified?.data?.status !== 'success') {
      return { ok: false, status: 'not_verified' };
    }
    if (!verified.data.tx_ref || verified.data.tx_ref !== payment.providerTxRef) {
      throw new BadRequestException('Verified provider transaction reference is missing or does not match order payment');
    }

    const paidAmt = new Decimal(String(verified.data.amount ?? '0')).toDecimalPlaces(2);
    const expectedAmt = new Decimal(String(payment.amount)).toDecimalPlaces(2);
    if (
      verified.data.currency !== 'ETB' ||
      payment.currency !== 'ETB' ||
      verified.data.currency !== payment.currency ||
      !paidAmt.eq(expectedAmt)
    ) {
      throw new BadRequestException(
        'Verified payment amount or currency does not exactly match order payment (ETB exact amount required)',
      );
    }

    const verifiedStatus = verified.data.status;
    const verifiedCurrency = verified.data.currency;

    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.onlinePayment.updateMany({
        where: { id: payment.id, status: { not: 'PAID' } },
        data: {
          status: 'PAID',
          providerEventId: eventId,
          verifiedAt: new Date(),
          rawPayloadSanitized: {
            status: verifiedStatus,
            amount: paidAmt.toFixed(2),
            currency: verifiedCurrency,
          },
        },
      });
      if (claim.count === 0) {
        return { ok: true, idempotent: true };
      }

      const orderConfirmed = await tx.onlineOrder.updateMany({
        where: { id: payment.orderId, status: 'PENDING_PAYMENT' },
        data: {
          paymentStatus: 'PAID',
          status: 'CONFIRMED',
          reservationExpiresAt: null,
        },
      });
      if (orderConfirmed.count === 0) {
        const updatedOrder = await tx.onlineOrder.update({
          where: { id: payment.orderId },
          data: {
            paymentStatus: 'PAID',
            reservationExpiresAt: null,
          },
          select: { status: true },
        });
        await tx.onlineOrderStatusHistory.create({
          data: {
            orderId: payment.orderId,
            fromStatus: updatedOrder?.status ?? payment.order.status,
            toStatus: updatedOrder?.status ?? payment.order.status,
            note: 'Late verified Chapa payment received on non-pending order — manual reconciliation/refund review required',
            actorType: 'SYSTEM',
          },
        });
      } else {
        await tx.onlineOrderStatusHistory.create({
          data: {
            orderId: payment.orderId,
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'CONFIRMED',
            note: 'Payment verified via Chapa gateway',
            actorType: 'SYSTEM',
          },
        });
      }

      return { ok: true, status: 'PAID' };
    });
  }

  // ── Admin Order Management (Staff RBAC) ──────────────────────────────────
  async adminListOrders(query: {
    status?: string;
    paymentStatus?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where = {
      ...(query.status ? { status: query.status as never } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus as never } : {}),
      ...(query.search
        ? {
            OR: [
              { orderNumber: { contains: query.search, mode: 'insensitive' as const } },
              { customer: { name: { contains: query.search, mode: 'insensitive' as const } } },
              { customer: { phone: { contains: query.search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, orders] = await this.prisma.$transaction([
      this.prisma.onlineOrder.count({ where }),
      this.prisma.onlineOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, name: true, phone: true, email: true } },
          warehouse: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    return { data: orders, meta: buildMeta(total, page, limit) };
  }

  async adminGetOrder(id: string) {
    const order = await this.prisma.onlineOrder.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
        branch: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        items: true,
        payments: true,
        refunds: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException('Online order not found');
    return order;
  }

  async adminGetReceiptFilePath(orderId: string, paymentId: string): Promise<string> {
    const payment = await this.prisma.onlinePayment.findFirst({
      where: { id: paymentId, orderId },
    });
    if (!payment?.bankReceiptPath) throw new NotFoundException('Receipt not found');
    const resolved = path.resolve(PRIVATE_RECEIPT_DIR, payment.bankReceiptPath);
    if (!resolved.startsWith(`${PRIVATE_RECEIPT_DIR}${path.sep}`) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Receipt file not found');
    }
    return resolved;
  }

  async adminVerifyPayment(id: string, dto: VerifyOnlinePaymentDto, actor: UserPayload) {
    const order = await this.prisma.onlineOrder.findUnique({
      where: { id },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Online order not found');
    const payment = order.payments[0];
    if (!payment) throw new BadRequestException('No payment record found');

    if (dto.decision === 'APPROVE') {
      await this.prisma.$transaction([
        this.prisma.onlinePayment.update({
          where: { id: payment.id },
          data: { status: 'PAID', verifiedById: actor.sub, verifiedAt: new Date() },
        }),
        this.prisma.onlineOrder.update({
          where: { id },
          data: {
            paymentStatus: 'PAID',
            status: ['PENDING_PAYMENT', 'PENDING_CONFIRMATION'].includes(order.status)
              ? 'CONFIRMED'
              : order.status,
            reservationExpiresAt: null,
          },
        }),
        this.prisma.onlineOrderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: order.status,
            toStatus: ['PENDING_PAYMENT', 'PENDING_CONFIRMATION'].includes(order.status)
              ? 'CONFIRMED'
              : order.status,
            note: dto.note || 'Payment verified by staff',
            actorType: 'STAFF',
            actorId: actor.sub,
          },
        }),
      ]);
    } else {
      await this.prisma.$transaction([
        this.prisma.onlinePayment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', verifiedById: actor.sub, verifiedAt: new Date() },
        }),
        this.prisma.onlineOrder.update({
          where: { id },
          data: { paymentStatus: 'FAILED' },
        }),
        this.prisma.onlineOrderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: order.status,
            toStatus: order.status,
            note: dto.note || 'Payment rejected by staff',
            actorType: 'STAFF',
            actorId: actor.sub,
          },
        }),
      ]);
    }

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: `ONLINE_PAYMENT_${dto.decision}D`,
      entityType: 'onlineOrder',
      entityId: id,
      afterData: { decision: dto.decision, note: dto.note },
    });

    return this.adminGetOrder(id);
  }

  async adminUpdateStatus(id: string, dto: UpdateOnlineOrderStatusDto, actor: UserPayload) {
    if (dto.status === 'CANCELLED') {
      return this.cancelAndReleaseReservation(id, 'STAFF', actor.sub, dto.note || 'Cancelled by staff', actor.email);
    }

    const order = await this.prisma.onlineOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Online order not found');

    const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Invalid status transition from ${order.status} to ${dto.status}`,
      );
    }

    const shouldDeductStock =
      ['OUT_FOR_DELIVERY', 'READY_FOR_PICKUP', 'DELIVERED'].includes(dto.status) &&
      !order.stockDeductedAt;

    await this.prisma.$transaction(async (tx) => {
      if (shouldDeductStock) {
        // Convert onlineResvQty -> final ON_HAND deduction exactly once
        for (const item of order.items) {
          const qty = new Decimal(String(item.quantity)).toNumber();
          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: order.warehouseId,
              movementType: 'ONLINE_SALE',
              quantity: new Decimal(String(item.quantity)).negated().toFixed(4),
              fromState: 'RESERVED_FOR_ONLINE',
              toState: 'ON_HAND',
              sourceType: 'ONLINE_ORDER',
              sourceId: order.id,
              actorId: actor.sub,
              actorEmail: actor.email,
              reasonCode: 'ONLINE_FULFILLMENT',
            },
          });
          await applyStockDelta(tx as never, item.variantId, order.warehouseId, {
            onHandQty: -qty,
            onlineResvQty: -qty,
          });
        }
      }

      // COD orders collected on delivery
      const markCodPaid =
        dto.status === 'DELIVERED' &&
        order.paymentMethod === 'CASH_ON_DELIVERY' &&
        order.paymentStatus !== 'PAID';

      await tx.onlineOrder.update({
        where: { id },
        data: {
          status: dto.status as never,
          ...(shouldDeductStock ? { stockDeductedAt: new Date() } : {}),
          ...(markCodPaid ? { paymentStatus: 'PAID' } : {}),
          reservationExpiresAt: null,
        },
      });

      if (markCodPaid) {
        await tx.onlinePayment.updateMany({
          where: { orderId: id },
          data: { status: 'PAID', verifiedById: actor.sub, verifiedAt: new Date() },
        });
      }

      await tx.onlineOrderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: dto.status as never,
          note: dto.note || `Status updated to ${dto.status.replace(/_/g, ' ')}`,
          actorType: 'STAFF',
          actorId: actor.sub,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'ONLINE_ORDER_STATUS_UPDATED',
      entityType: 'onlineOrder',
      entityId: id,
      afterData: { from: order.status, to: dto.status, stockDeducted: shouldDeductStock },
    });

    return this.adminGetOrder(id);
  }

  async adminCreateRefund(id: string, dto: CreateOnlineRefundDto, actor: UserPayload) {
    const order = await this.prisma.onlineOrder.findUnique({
      where: { id },
      include: { items: true, payments: true },
    });
    if (!order) throw new NotFoundException('Online order not found');
    if (order.currency !== 'ETB') {
      throw new BadRequestException(
        `Online refunds are strictly ETB-only (order currency is ${order.currency})`,
      );
    }
    const amount = new Decimal(dto.amount);
    if (amount.lte(0) || amount.gt(new Decimal(String(order.total)))) {
      throw new BadRequestException('Refund amount must be positive and cannot exceed order total');
    }

    const restock = dto.restockCondition ?? 'NONE';

    await this.prisma.$transaction(async (tx) => {
      await tx.onlineRefund.create({
        data: {
          orderId: id,
          paymentId: order.payments[0]?.id ?? null,
          amount: amount.toFixed(4),
          currency: 'ETB',
          reason: dto.reason.trim(),
          status: 'PROCESSED',
          providerRefundRef: dto.providerRefundRef?.trim() || null,
          processedById: actor.sub,
          processedAt: new Date(),
        },
      });

      if (restock !== 'NONE' && order.stockDeductedAt) {
        for (const item of order.items) {
          const qty = new Decimal(String(item.quantity)).toNumber();
          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: order.warehouseId,
              movementType: restock === 'RESALEABLE' ? 'ONLINE_RETURN' : 'ONLINE_RETURN_DAMAGED',
              quantity: String(item.quantity),
              fromState: 'ON_HAND',
              toState: restock === 'RESALEABLE' ? 'ON_HAND' : 'DAMAGED',
              sourceType: 'ONLINE_REFUND',
              sourceId: id,
              actorId: actor.sub,
              actorEmail: actor.email,
              reasonCode: 'ONLINE_REFUND',
              notes: dto.reason.trim(),
            },
          });
          await applyStockDelta(
            tx as never,
            item.variantId,
            order.warehouseId,
            restock === 'RESALEABLE' ? { onHandQty: qty } : { damagedQty: qty },
          );
        }
      }

      await tx.onlineOrder.update({
        where: { id },
        data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
      });

      await tx.onlineOrderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: 'REFUNDED',
          note: `Refund processed (${order.currency} ${amount.toFixed(2)}): ${dto.reason.trim()}`,
          actorType: 'STAFF',
          actorId: actor.sub,
        },
      });
    });

    return this.adminGetOrder(id);
  }

  async cancelAndReleaseReservation(
    orderId: string,
    actorType: 'CUSTOMER' | 'STAFF' | 'SYSTEM',
    actorId: string | null,
    note: string,
    actorEmail = 'system@eims.local',
  ) {
    const order = await this.prisma.onlineOrder.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Online order not found');
    if (order.status === 'CANCELLED') {
      throw new ConflictException('Order is already cancelled');
    }
    if (['OUT_FOR_DELIVERY', 'DELIVERED', 'REFUNDED'].includes(order.status)) {
      throw new BadRequestException(`Orders in ${order.status} status cannot be cancelled`);
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.onlineOrder.updateMany({
        where: { id: orderId, status: { not: 'CANCELLED' } },
        data: { status: 'CANCELLED', reservationExpiresAt: null },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Order is already cancelled');
      }

      // Release reserved stock only if not already converted to final sale deduction
      if (!order.stockDeductedAt) {
        for (const item of order.items) {
          const qty = new Decimal(String(item.quantity)).toNumber();
          await tx.stockMovement.create({
            data: {
              variantId: item.variantId,
              warehouseId: order.warehouseId,
              movementType: 'ONLINE_RESERVATION_RELEASE',
              quantity: new Decimal(String(item.quantity)).negated().toFixed(4),
              fromState: 'RESERVED_FOR_ONLINE',
              toState: 'ON_HAND',
              sourceType: 'ONLINE_ORDER_CANCEL',
              sourceId: orderId,
              actorId,
              actorEmail,
              reasonCode: 'ONLINE_CANCEL',
              notes: note,
            },
          });
          await applyStockDelta(tx as never, item.variantId, order.warehouseId, {
            onlineResvQty: -qty,
          });
        }
      }

      await tx.onlineOrderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: 'CANCELLED',
          note,
          actorType,
          actorId,
        },
      });
    });

    return this.prisma.onlineOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async expireStaleReservations(): Promise<number> {
    const expired = await this.prisma.onlineOrder.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        reservationExpiresAt: { lt: new Date() },
      },
      select: { id: true },
      take: 50,
    });
    let count = 0;
    for (const o of expired) {
      try {
        await this.cancelAndReleaseReservation(
          o.id,
          'SYSTEM',
          null,
          'Reservation expired automatically due to unpaid timeout',
        );
        count++;
      } catch {
        // Already cancelled/paid concurrently
      }
    }
    return count;
  }
}
