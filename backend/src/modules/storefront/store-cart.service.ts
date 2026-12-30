import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveOnlineEtbPrice } from '../../common/utils/currency.util';
import {
  assertOnlineStoreEnabled,
  readOnlineStoreEnabled,
} from './store-enabled.util';

@Injectable()
export class StoreCartService {
  constructor(private readonly prisma: PrismaService) {}

  private hashToken(plain: string): string {
    return createHash('sha256').update(plain).digest('hex');
  }

  private async getOnlineWarehouseIds(): Promise<string[]> {
    const whs = await this.prisma.warehouse.findMany({
      where: { isActive: true, isOnlineFulfillment: true },
      select: { id: true },
    });
    return whs.map((w) => w.id);
  }

  private async findOrCreateCart(
    customerAccountId?: string,
    guestToken?: string,
  ): Promise<{ cartId: string; newGuestToken?: string }> {
    if (customerAccountId) {
      const existing = await this.prisma.onlineCart.findUnique({
        where: { customerAccountId },
        select: { id: true },
      });
      if (existing) return { cartId: existing.id };
      const created = await this.prisma.onlineCart.create({
        data: {
          customerAccountId,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        select: { id: true },
      });
      return { cartId: created.id };
    }

    if (guestToken) {
      const existing = await this.prisma.onlineCart.findUnique({
        where: { guestTokenHash: this.hashToken(guestToken) },
        select: { id: true },
      });
      if (existing) return { cartId: existing.id };
    }

    const newGuestToken = randomBytes(32).toString('hex');
    const created = await this.prisma.onlineCart.create({
      data: {
        guestTokenHash: this.hashToken(newGuestToken),
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
      select: { id: true },
    });
    return { cartId: created.id, newGuestToken };
  }

  async getCart(customerAccountId?: string, guestToken?: string) {
    const enabled = await readOnlineStoreEnabled(this.prisma);
    if (!enabled) {
      return { items: [], itemCount: 0, subtotal: '0.00', hasStockIssues: false };
    }
    const cart = customerAccountId
      ? await this.prisma.onlineCart.findUnique({
          where: { customerAccountId },
          include: { items: true },
        })
      : guestToken
        ? await this.prisma.onlineCart.findUnique({
            where: { guestTokenHash: this.hashToken(guestToken) },
            include: { items: true },
          })
        : null;

    if (!cart || cart.items.length === 0) {
      return { items: [], itemCount: 0, subtotal: '0.00', hasStockIssues: false };
    }

    const onlineWarehouseIds = await this.getOnlineWarehouseIds();
    const variantIds = cart.items.map((i) => i.variantId);
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: {
        id: true,
        sku: true,
        attributes: true,
        retailPrice: true,
        onlinePrice: true,
        priceCurrency: true,
        onlineCurrency: true,
        imageUrl: true,
        isActive: true,
        isPublishedOnline: true,
        product: {
          select: {
            id: true,
            slug: true,
            name: true,
            imageUrl: true,
            isActive: true,
            isPublished: true,
          },
        },
        stockBalances:
          onlineWarehouseIds.length > 0
            ? {
                where: { warehouseId: { in: onlineWarehouseIds } },
                select: {
                  onHandQty: true,
                  reservedQty: true,
                  repairResvQty: true,
                  onlineResvQty: true,
                },
              }
            : false,
      },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    let subtotal = new Decimal(0);
    let itemCount = 0;
    let hasStockIssues = false;

    const items = cart.items
      .map((ci) => {
        const v = variantMap.get(ci.variantId);
        if (!v) return null;
        const balances = Array.isArray(v.stockBalances) ? v.stockBalances : [];
        const available = balances.reduce((sum, b) => {
          const av = new Decimal(String(b.onHandQty))
            .minus(String(b.reservedQty))
            .minus(String(b.repairResvQty))
            .minus(String(b.onlineResvQty ?? 0));
          return sum.plus(av.gt(0) ? av : 0);
        }, new Decimal(0));

        const qty = new Decimal(String(ci.quantity));
        const resolvedEtb = resolveOnlineEtbPrice(v);
        const unitPrice = resolvedEtb ?? new Decimal(0);
        const lineTotal = qty.times(unitPrice);
        const isAvailableOnline =
          v.isActive && v.isPublishedOnline && v.product.isActive && v.product.isPublished;
        const stockIssue = !isAvailableOnline
          ? 'No longer available online'
          : !resolvedEtb
            ? 'Missing approved ETB online price'
            : available.lt(qty)
              ? `Only ${available.toNumber()} available`
              : null;
        if (stockIssue) hasStockIssues = true;

        subtotal = subtotal.plus(lineTotal);
        itemCount += qty.toNumber();

        return {
          variantId: v.id,
          productId: v.product.id,
          slug: v.product.slug || v.product.id,
          productName: v.product.name,
          sku: v.sku,
          attributes: v.attributes,
          imageUrl: v.imageUrl || v.product.imageUrl || null,
          quantity: qty.toNumber(),
          unitPrice: unitPrice.toFixed(2),
          currency: 'ETB' as const,
          lineTotal: lineTotal.toFixed(2),
          availableStock: available.toNumber(),
          stockIssue,
        };
      })
      .filter(Boolean);

    return {
      items,
      itemCount,
      subtotal: subtotal.toFixed(2),
      hasStockIssues,
    };
  }

  async addOrUpdateItem(
    variantId: string,
    quantityRaw: string,
    customerAccountId?: string,
    guestToken?: string,
  ) {
    await assertOnlineStoreEnabled(this.prisma);
    const qty = new Decimal(quantityRaw);
    if (qty.lte(0) || !qty.isInteger()) {
      throw new BadRequestException('Quantity must be a positive whole number');
    }

    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { select: { isActive: true, isPublished: true, name: true } } },
    });
    if (!variant || !variant.isActive || !variant.isPublishedOnline || !variant.product.isActive || !variant.product.isPublished) {
      throw new NotFoundException('Product variant is not available online');
    }
    if (!resolveOnlineEtbPrice(variant)) {
      throw new BadRequestException(
        `Variant ${variant.sku} does not have an approved ETB price for online purchase`,
      );
    }

    const onlineWarehouseIds = await this.getOnlineWarehouseIds();
    if (onlineWarehouseIds.length > 0) {
      const balances = await this.prisma.stockBalance.findMany({
        where: { variantId, warehouseId: { in: onlineWarehouseIds } },
      });
      const available = balances.reduce((sum, b) => {
        const av = new Decimal(String(b.onHandQty))
          .minus(String(b.reservedQty))
          .minus(String(b.repairResvQty))
          .minus(String(b.onlineResvQty ?? 0));
        return sum.plus(av.gt(0) ? av : 0);
      }, new Decimal(0));
      if (qty.gt(available)) {
        throw new BadRequestException(
          `Only ${available.toNumber()} unit(s) available for ${variant.sku}`,
        );
      }
    }

    const { cartId, newGuestToken } = await this.findOrCreateCart(customerAccountId, guestToken);

    await this.prisma.onlineCartItem.upsert({
      where: { cartId_variantId: { cartId, variantId } },
      create: { cartId, variantId, quantity: qty.toFixed(4) },
      update: { quantity: qty.toFixed(4) },
    });

    const cart = await this.getCart(customerAccountId, newGuestToken || guestToken);
    return { cart, newGuestToken };
  }

  async removeItem(variantId: string, customerAccountId?: string, guestToken?: string) {
    const cart = customerAccountId
      ? await this.prisma.onlineCart.findUnique({ where: { customerAccountId }, select: { id: true } })
      : guestToken
        ? await this.prisma.onlineCart.findUnique({ where: { guestTokenHash: this.hashToken(guestToken) }, select: { id: true } })
        : null;

    if (cart) {
      await this.prisma.onlineCartItem.deleteMany({
        where: { cartId: cart.id, variantId },
      });
    }
    return this.getCart(customerAccountId, guestToken);
  }

  async clearCart(customerAccountId?: string, guestToken?: string) {
    const cart = customerAccountId
      ? await this.prisma.onlineCart.findUnique({ where: { customerAccountId }, select: { id: true } })
      : guestToken
        ? await this.prisma.onlineCart.findUnique({ where: { guestTokenHash: this.hashToken(guestToken) }, select: { id: true } })
        : null;

    if (cart) {
      await this.prisma.onlineCartItem.deleteMany({ where: { cartId: cart.id } });
    }
    return { items: [], itemCount: 0, subtotal: '0.00', hasStockIssues: false };
  }
}
