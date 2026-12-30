import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client';
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;
import { PrismaService } from '../../prisma/prisma.service';
import { buildMeta } from '../../common/dto/pagination.dto';
import { resolveOnlineEtbPrice } from '../../common/utils/currency.util';
import {
  assertOnlineStoreEnabled,
  isOnlineStoreEnabledValue,
} from './store-enabled.util';

export interface StoreCatalogQuery {
  q?: string;
  categoryId?: string;
  brandId?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc' | 'name_asc';
  page?: number;
  limit?: number;
}

@Injectable()
export class StorefrontCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async getOnlineWarehouseIds(): Promise<string[]> {
    const warehouses = await this.prisma.warehouse.findMany({
      where: { isActive: true, isOnlineFulfillment: true },
      select: { id: true },
    });
    return warehouses.map((w) => w.id);
  }

  private async getStoreConfig() {
    const fallbackInstructions =
      this.config.get<string>('app.onlineStore.bankTransferInstructions') ||
      'Transfer the exact order total and upload your payment receipt from your order page.';
    try {
      const rows = await this.prisma.setting.findMany({
        where: {
          key: {
            in: [
              'onlineStoreEnabled',
              'onlineCurrency',
              'onlineDefaultDeliveryFee',
              'onlineReservationMinutes',
              'onlineBankTransferExpiryHours',
              'onlineBankTransferInstructions',
            ],
          },
        },
      });
      const map = new Map(rows.map((r) => [r.key, r.value]));
      return {
        enabled: isOnlineStoreEnabledValue(map.get('onlineStoreEnabled')),
        currency: 'ETB' as const, // Online Store is strictly ETB only
        defaultDeliveryFee: map.get('onlineDefaultDeliveryFee') || '0',
        reservationMinutes: Number(map.get('onlineReservationMinutes') || 30),
        bankTransferExpiryHours: Number(map.get('onlineBankTransferExpiryHours') || 24),
        bankTransferInstructions:
          (map.get('onlineBankTransferInstructions') || '').trim() || fallbackInstructions,
      };
    } catch {
      return {
        enabled: false,
        currency: 'ETB' as const,
        defaultDeliveryFee: '0',
        reservationMinutes: 30,
        bankTransferExpiryHours: 24,
        bankTransferInstructions: fallbackInstructions,
      };
    }
  }

  async getMeta() {
    const [config, categories, brands, onlineWarehouseCount] = await Promise.all([
      this.getStoreConfig(),
      this.prisma.category.findMany({
        where: { isActive: true, products: { some: { isActive: true, isPublished: true } } },
        select: { id: true, name: true, sortOrder: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.brand.findMany({
        where: { isActive: true, products: { some: { isActive: true, isPublished: true } } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.warehouse.count({ where: { isActive: true, isOnlineFulfillment: true } }),
    ]);

    return {
      store: {
        ...config,
        hasFulfillmentWarehouse: onlineWarehouseCount > 0,
      },
      categories,
      brands,
    };
  }

  /**
   * Lists ONLY published & active products. Never selects costPrice,
   * wholesalePrice, supplier info, or internal notes.
   */
  async listProducts(query: StoreCatalogQuery) {
    await assertOnlineStoreEnabled(this.prisma);
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(48, Math.max(1, Number(query.limit ?? 12)));
    const onlineWarehouseIds = await this.getOnlineWarehouseIds();

    const where = {
      isActive: true,
      isPublished: true,
      variants: { some: { isActive: true, isPublishedOnline: true } },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.brandId ? { brandId: query.brandId } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' as const } },
              { model: { contains: query.q, mode: 'insensitive' as const } },
              { shortDescription: { contains: query.q, mode: 'insensitive' as const } },
              { variants: { some: { sku: { contains: query.q, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };

    const products = await this.prisma.product.findMany({
      where,
      select: {
        id: true,
        slug: true,
        name: true,
        model: true,
        shortDescription: true,
        imageUrl: true,
        warrantyDays: true,
        featuredOrder: true,
        createdAt: true,
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
        variants: {
          where: { isActive: true, isPublishedOnline: true },
          select: {
            id: true,
            sku: true,
            attributes: true,
            retailPrice: true,
            onlinePrice: true,
            priceCurrency: true,
            onlineCurrency: true,
            imageUrl: true,
            unitOfMeasure: true,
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
          orderBy: { retailPrice: 'asc' },
        },
      },
    });

    const mapped = products
      .map((p) => {
        const variants = p.variants
          .map((v) => {
            const effectivePrice = resolveOnlineEtbPrice(v);
            if (!effectivePrice) return null; // never expose USD or unpriced variants as ETB
            const balances = Array.isArray(v.stockBalances) ? v.stockBalances : [];
            const available = balances.reduce((sum, b) => {
              const av = new Decimal(String(b.onHandQty))
                .minus(String(b.reservedQty))
                .minus(String(b.repairResvQty))
                .minus(String(b.onlineResvQty ?? 0));
              return sum.plus(av.gt(0) ? av : 0);
            }, new Decimal(0));
            return {
              id: v.id,
              sku: v.sku,
              attributes: v.attributes,
              price: effectivePrice.toFixed(2),
              currency: 'ETB' as const,
              imageUrl: v.imageUrl || p.imageUrl || null,
              unitOfMeasure: v.unitOfMeasure,
              availableStock: available.toNumber(),
              isInStock: available.gt(0),
            };
          })
          .filter((v): v is NonNullable<typeof v> => v !== null);

        if (variants.length === 0) return null;

        const prices = variants.map((v) => parseFloat(v.price));
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);
        const totalAvailable = variants.reduce((s, v) => s + v.availableStock, 0);

        return {
          id: p.id,
          slug: p.slug || p.id,
          name: p.name,
          model: p.model,
          shortDescription: p.shortDescription,
          imageUrl: p.imageUrl || variants.find((v) => v.imageUrl)?.imageUrl || null,
          warrantyDays: p.warrantyDays,
          featuredOrder: p.featuredOrder,
          createdAt: p.createdAt,
          category: p.category,
          brand: p.brand,
          currency: 'ETB' as const,
          minPrice: minPrice.toFixed(2),
          maxPrice: maxPrice.toFixed(2),
          variantCount: variants.length,
          availableStock: totalAvailable,
          isInStock: totalAvailable > 0,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    const filtered = mapped.filter((p) => {
      const minP = parseFloat(p.minPrice);
      if (query.minPrice !== undefined && Number.isFinite(query.minPrice) && minP < query.minPrice) {
        return false;
      }
      if (query.maxPrice !== undefined && Number.isFinite(query.maxPrice) && minP > query.maxPrice) {
        return false;
      }
      if (query.inStockOnly && !p.isInStock) return false;
      return true;
    });

    filtered.sort((a, b) => {
      switch (query.sort) {
        case 'price_asc':
          return parseFloat(a.minPrice) - parseFloat(b.minPrice);
        case 'price_desc':
          return parseFloat(b.minPrice) - parseFloat(a.minPrice);
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'newest':
          return b.createdAt.getTime() - a.createdAt.getTime();
        case 'featured':
        default: {
          const fa = a.featuredOrder ?? Number.MAX_SAFE_INTEGER;
          const fb = b.featuredOrder ?? Number.MAX_SAFE_INTEGER;
          if (fa !== fb) return fa - fb;
          return b.createdAt.getTime() - a.createdAt.getTime();
        }
      }
    });

    const total = filtered.length;
    const paged = filtered.slice((page - 1) * limit, page * limit);
    return { data: paged, meta: buildMeta(total, page, limit) };
  }

  async getProductDetail(slugOrId: string) {
    await assertOnlineStoreEnabled(this.prisma);
    const onlineWarehouseIds = await this.getOnlineWarehouseIds();
    const product = await this.prisma.product.findFirst({
      where: {
        isActive: true,
        isPublished: true,
        OR: [{ slug: slugOrId }, { id: slugOrId }],
      },
      select: {
        id: true,
        slug: true,
        name: true,
        model: true,
        shortDescription: true,
        description: true,
        specifications: true,
        imageUrl: true,
        warrantyDays: true,
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
        variants: {
          where: { isActive: true, isPublishedOnline: true },
          select: {
            id: true,
            sku: true,
            attributes: true,
            retailPrice: true,
            onlinePrice: true,
            priceCurrency: true,
            onlineCurrency: true,
            imageUrl: true,
            unitOfMeasure: true,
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
          orderBy: { sku: 'asc' },
        },
      },
    });

    if (!product) throw new NotFoundException('Product not found');

    const variants = product.variants
      .map((v) => {
        const effectivePrice = resolveOnlineEtbPrice(v);
        if (!effectivePrice) return null; // never expose USD or unpriced variants as ETB
        const balances = Array.isArray(v.stockBalances) ? v.stockBalances : [];
        const available = balances.reduce((sum, b) => {
          const av = new Decimal(String(b.onHandQty))
            .minus(String(b.reservedQty))
            .minus(String(b.repairResvQty))
            .minus(String(b.onlineResvQty ?? 0));
          return sum.plus(av.gt(0) ? av : 0);
        }, new Decimal(0));
        return {
          id: v.id,
          sku: v.sku,
          attributes: v.attributes,
          price: effectivePrice.toFixed(2),
          currency: 'ETB' as const,
          imageUrl: v.imageUrl || product.imageUrl || null,
          unitOfMeasure: v.unitOfMeasure,
          availableStock: available.toNumber(),
          isInStock: available.gt(0),
        };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);

    if (variants.length === 0) throw new NotFoundException('Product not found');

    return {
      ...product,
      currency: 'ETB' as const,
      slug: product.slug || product.id,
      variants,
    };
  }
}
