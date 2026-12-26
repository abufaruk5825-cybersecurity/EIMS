import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto, buildMeta } from '../../common/dto/pagination.dto';
import { resolveOnlineEtbPrice } from '../../common/utils/currency.util';
import {
  CreateProductDto,
  UpdateProductDto,
  CreateVariantDto,
  UpdateVariantDto,
  UpdatePricesDto,
  AddBarcodeDto,
} from './dto/product.dto';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto';
import { CreateBrandDto, UpdateBrandDto } from './dto/brand.dto';
import { removeLocalProductImageFile } from './product-image.util';

// ─── Category operations ───────────────────────────────────────────────────

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Categories ────────────────────────────────────────────────────────────

  async findAllCategories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        parentId: true,
        sortOrder: true,
        isActive: true,
        _count: { select: { products: true } },
      },
    });
  }

  async createCategory(dto: CreateCategoryDto, actor: UserPayload) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) throw new BadRequestException('Parent category not found');
    }

    const category = await this.prisma.category.create({
      data: {
        name: dto.name,
        parentId: dto.parentId ?? null,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CATEGORY_CREATED',
      entityType: 'category',
      entityId: category.id,
      afterData: { name: category.name },
    });

    return category;
  }

  async updateCategory(id: string, dto: UpdateCategoryDto, actor: UserPayload) {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        parentId: dto.parentId,
        sortOrder: dto.sortOrder,
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CATEGORY_UPDATED',
      entityType: 'category',
      entityId: id,
      afterData: { name: updated.name },
    });

    return updated;
  }

  async deleteCategory(id: string, actor: UserPayload) {
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');

    const usageCount = await this.prisma.product.count({ where: { categoryId: id } });
    if (usageCount > 0) {
      throw new BadRequestException(
        `Category is referenced by ${usageCount} product(s) — reassign them first`,
      );
    }

    await this.prisma.category.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'CATEGORY_DELETED',
      entityType: 'category',
      entityId: id,
      afterData: { name: category.name },
    });

    return { id, deleted: true };
  }

  // ── Brands ────────────────────────────────────────────────────────────────

  async findAllBrands() {
    return this.prisma.brand.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        isActive: true,
        _count: { select: { products: true } },
      },
    });
  }

  async createBrand(dto: CreateBrandDto, actor: UserPayload) {
    const existing = await this.prisma.brand.findUnique({
      where: { name: dto.name },
    });
    if (existing) throw new ConflictException('A brand with this name already exists');

    const brand = await this.prisma.brand.create({ data: { name: dto.name } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BRAND_CREATED',
      entityType: 'brand',
      entityId: brand.id,
      afterData: { name: brand.name },
    });

    return brand;
  }

  async updateBrand(id: string, dto: UpdateBrandDto, actor: UserPayload) {
    const brand = await this.prisma.brand.findUnique({ where: { id } });
    if (!brand) throw new NotFoundException('Brand not found');

    if (dto.name && dto.name !== brand.name) {
      const conflict = await this.prisma.brand.findUnique({
        where: { name: dto.name },
      });
      if (conflict) throw new ConflictException('A brand with this name already exists');
    }

    const updated = await this.prisma.brand.update({
      where: { id },
      data: { name: dto.name },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BRAND_UPDATED',
      entityType: 'brand',
      entityId: id,
      afterData: { name: updated.name },
    });

    return updated;
  }

  async deleteBrand(id: string, actor: UserPayload) {
    const brand = await this.prisma.brand.findUnique({ where: { id } });
    if (!brand) throw new NotFoundException('Brand not found');

    const count = await this.prisma.product.count({ where: { brandId: id } });
    if (count > 0) {
      throw new BadRequestException(
        `Brand is referenced by ${count} product(s) — reassign them first`,
      );
    }

    await this.prisma.brand.update({ where: { id }, data: { isActive: false } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BRAND_DELETED',
      entityType: 'brand',
      entityId: id,
      afterData: { name: brand.name },
    });

    return { id, deleted: true };
  }

  // ── Products ──────────────────────────────────────────────────────────────

  async findAllProducts(
    pagination: PaginationDto,
    search?: string,
    categoryId?: string,
    includeInactive?: boolean,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 20;

    const where = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(categoryId ? { categoryId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { model: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, products] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          model: true,
          imageUrl: true,
          isPublished: true,
          publishedAt: true,
          slug: true,
          shortDescription: true,
          specifications: true,
          isActive: true,
          isSerialTracked: true,
          warrantyDays: true,
          createdAt: true,
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
          _count: { select: { variants: true } },
        },
      }),
    ]);

    return { data: products, meta: buildMeta(total, page, limit) };
  }

  async findOneProduct(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        brand: { select: { id: true, name: true } },
        variants: {
          where: { isActive: true },
          include: {
            barcodes: {
              select: { barcode: true, isPrimary: true },
            },
          },
          orderBy: { sku: 'asc' },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async createProduct(dto: CreateProductDto, actor: UserPayload) {
    const [category, brand] = await Promise.all([
      this.prisma.category.findUnique({ where: { id: dto.categoryId } }),
      this.prisma.brand.findUnique({ where: { id: dto.brandId } }),
    ]);
    if (!category) throw new BadRequestException('Category not found');
    if (!brand) throw new BadRequestException('Brand not found');

    const normalizedSlug =
      dto.slug !== undefined
        ? dto.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || null
        : undefined;

    const product = await this.prisma.product.create({
      data: {
        categoryId: dto.categoryId,
        brandId: dto.brandId,
        name: dto.name,
        model: dto.model,
        description: dto.description,
        warrantyDays: dto.warrantyDays,
        isSerialTracked: dto.isSerialTracked ?? false,
        imageUrl: dto.imageUrl ?? null,
        ...(dto.isPublished !== undefined
          ? {
              isPublished: dto.isPublished,
              publishedAt: dto.isPublished ? new Date() : null,
            }
          : {}),
        ...(normalizedSlug !== undefined ? { slug: normalizedSlug } : {}),
        ...(dto.shortDescription !== undefined
          ? { shortDescription: dto.shortDescription.trim() || null }
          : {}),
        ...(dto.specifications !== undefined
          ? { specifications: dto.specifications as never }
          : {}),
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: product.id,
      afterData: { name: product.name, categoryId: dto.categoryId, hasImage: Boolean(product.imageUrl) },
    });

    return product;
  }

  async updateProduct(id: string, dto: UpdateProductDto, actor: UserPayload) {
    const before = await this.prisma.product.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Product not found');

    if (dto.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!cat) throw new BadRequestException('Category not found');
    }
    if (dto.brandId) {
      const br = await this.prisma.brand.findUnique({ where: { id: dto.brandId } });
      if (!br) throw new BadRequestException('Brand not found');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        categoryId: dto.categoryId,
        brandId: dto.brandId,
        name: dto.name,
        model: dto.model,
        description: dto.description,
        warrantyDays: dto.warrantyDays,
        isSerialTracked: dto.isSerialTracked,
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
        ...(dto.isPublished !== undefined
          ? {
              isPublished: dto.isPublished,
              publishedAt: dto.isPublished ? (before.publishedAt ?? new Date()) : null,
            }
          : {}),
        ...(dto.slug !== undefined
          ? {
              slug:
                dto.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') ||
                null,
            }
          : {}),
        ...(dto.shortDescription !== undefined
          ? { shortDescription: dto.shortDescription.trim() || null }
          : {}),
        ...(dto.specifications !== undefined ? { specifications: dto.specifications as never } : {}),
      },
    });

    // Clean up replaced/removed local upload file only if no other product/variant references it
    if (
      dto.imageUrl !== undefined &&
      before.imageUrl &&
      before.imageUrl !== updated.imageUrl &&
      typeof this.prisma.product.count === 'function' &&
      typeof this.prisma.productVariant.count === 'function'
    ) {
      const [otherProducts, otherVariants] = await Promise.all([
        this.prisma.product.count({ where: { imageUrl: before.imageUrl, id: { not: id } } }),
        this.prisma.productVariant.count({ where: { imageUrl: before.imageUrl } }),
      ]);
      if (otherProducts === 0 && otherVariants === 0) {
        removeLocalProductImageFile(before.imageUrl);
      }
    }

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: id,
      beforeData: { name: before.name },
      afterData: { name: updated.name },
    });

    return updated;
  }

  async archiveProduct(id: string, actor: UserPayload) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');

    await this.prisma.product.update({ where: { id }, data: { isActive: false } });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'PRODUCT_ARCHIVED',
      entityType: 'product',
      entityId: id,
      afterData: { name: product.name },
    });

    return { id, isActive: false };
  }

  // ── Variants ──────────────────────────────────────────────────────────────

  async findAllVariants(
    pagination: PaginationDto,
    search?: string,
    categoryId?: string,
    warehouseId?: string,
  ) {
    const page = pagination.page ?? 1;
    const limit = pagination.take ?? pagination.limit ?? 50;

    const where = {
      isActive: true,
      product: {
        isActive: true,
        ...(categoryId ? { categoryId } : {}),
      },
      ...(search
        ? {
            OR: [
              { sku: { contains: search, mode: 'insensitive' as const } },
              { product: { name: { contains: search, mode: 'insensitive' as const } } },
              { barcodes: { some: { barcode: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };

    const [total, variants] = await this.prisma.$transaction([
      this.prisma.productVariant.count({ where }),
      this.prisma.productVariant.findMany({
        where,
        orderBy: { sku: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              model: true,
              imageUrl: true,
              category: { select: { id: true, name: true } },
              brand: { select: { id: true, name: true } },
            },
          },
          barcodes: { select: { barcode: true, isPrimary: true } },
          ...(warehouseId
            ? {
                stockBalances: {
                  where: { warehouseId },
                  select: {
                    onHandQty: true,
                    reservedQty: true,
                    repairResvQty: true,
                    onlineResvQty: true,
                  },
                },
              }
            : {}),
        },
      }),
    ]);

    if (!warehouseId) {
      return { data: variants, meta: buildMeta(total, page, limit) };
    }

    const enriched = variants.map((v) => {
      const bal = (
        v as {
          stockBalances?: Array<{
            onHandQty: unknown;
            reservedQty: unknown;
            repairResvQty: unknown;
            onlineResvQty?: unknown;
          }>;
        }
      ).stockBalances?.[0];
      const onHand = bal ? Number(bal.onHandQty) : 0;
      const reserved = bal ? Number(bal.reservedQty) : 0;
      const repairResv = bal ? Number(bal.repairResvQty) : 0;
      const onlineResv = bal ? Number(bal.onlineResvQty ?? 0) : 0;
      const availableStock = Math.max(0, onHand - reserved - repairResv - onlineResv);
      return {
        ...v,
        availableStock: String(availableStock),
      };
    });

    return { data: enriched, meta: buildMeta(total, page, limit) };
  }

  async createVariant(productId: string, dto: CreateVariantDto, actor: UserPayload) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    const skuExists = await this.prisma.productVariant.findUnique({
      where: { sku: dto.sku },
    });
    if (skuExists) throw new ConflictException('SKU already exists');

    if (dto.onlinePrice !== undefined && dto.onlinePrice !== null) {
      const parsed = Number(dto.onlinePrice);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new BadRequestException('onlinePrice must be greater than 0');
      }
    }

    if (dto.isPublishedOnline === true) {
      const resolvedEtb = resolveOnlineEtbPrice({
        sku: dto.sku,
        retailPrice: dto.retailPrice,
        onlinePrice: dto.onlinePrice,
        priceCurrency: dto.priceCurrency ?? null,
      });
      if (!resolvedEtb) {
        throw new BadRequestException(
          'Publishing a variant online requires either priceCurrency=ETB or an explicit ETB onlinePrice.',
        );
      }
    }

    const variant = await this.prisma.productVariant.create({
      data: {
        productId,
        sku: dto.sku,
        attributes: (dto.attributes ?? {}) as never,
        retailPrice: dto.retailPrice,
        wholesalePrice: dto.wholesalePrice,
        costPrice: dto.costPrice,
        ...(dto.priceCurrency !== undefined ? { priceCurrency: dto.priceCurrency } : {}),
        ...(dto.costCurrency !== undefined ? { costCurrency: dto.costCurrency } : {}),
        onlineCurrency: 'ETB',
        unitOfMeasure: dto.unitOfMeasure ?? 'Each',
        reorderPoint: dto.reorderPoint ?? 5,
        imageUrl: dto.imageUrl,
        ...(dto.isPublishedOnline !== undefined
          ? { isPublishedOnline: dto.isPublishedOnline }
          : {}),
        ...(dto.onlinePrice !== undefined ? { onlinePrice: dto.onlinePrice } : {}),
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'VARIANT_CREATED',
      entityType: 'productVariant',
      entityId: variant.id,
      afterData: {
        sku: variant.sku,
        productId,
        isPublishedOnline: dto.isPublishedOnline,
        onlinePrice: dto.onlinePrice,
      },
    });

    return variant;
  }

  async updateVariant(id: string, dto: UpdateVariantDto, actor: UserPayload) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');

    if (dto.sku && dto.sku !== variant.sku) {
      const conflict = await this.prisma.productVariant.findUnique({
        where: { sku: dto.sku },
      });
      if (conflict) throw new ConflictException('SKU already exists');
    }

    if (dto.onlinePrice !== undefined && dto.onlinePrice !== null) {
      const parsed = Number(dto.onlinePrice);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new BadRequestException('onlinePrice must be greater than 0');
      }
    }

    const existingVariant = variant as {
      retailPrice?: unknown;
      onlinePrice?: unknown;
      priceCurrency?: string | null;
      isPublishedOnline?: boolean;
    };
    const nextPublishedOnline =
      dto.isPublishedOnline !== undefined
        ? dto.isPublishedOnline
        : Boolean(existingVariant.isPublishedOnline);
    const nextPriceCurrency =
      dto.priceCurrency !== undefined
        ? dto.priceCurrency
        : (existingVariant.priceCurrency ?? null);
    const nextOnlinePrice =
      dto.onlinePrice !== undefined ? dto.onlinePrice : existingVariant.onlinePrice;
    const nextRetailPrice =
      dto.retailPrice !== undefined ? dto.retailPrice : existingVariant.retailPrice;

    if (
      nextPublishedOnline &&
      (dto.isPublishedOnline !== undefined ||
        dto.priceCurrency !== undefined ||
        dto.onlinePrice !== undefined)
    ) {
      const resolvedEtb = resolveOnlineEtbPrice({
        sku: dto.sku ?? variant.sku,
        retailPrice: nextRetailPrice,
        onlinePrice: nextOnlinePrice,
        priceCurrency: nextPriceCurrency,
      });
      if (!resolvedEtb) {
        throw new BadRequestException(
          `Variant ${dto.sku ?? variant.sku} cannot be published online without priceCurrency=ETB or an explicit ETB onlinePrice.`,
        );
      }
    }

    const updated = await this.prisma.productVariant.update({
      where: { id },
      data: {
        sku: dto.sku,
        attributes: (dto.attributes ?? undefined) as never,
        retailPrice: dto.retailPrice,
        wholesalePrice: dto.wholesalePrice,
        costPrice: dto.costPrice,
        ...(dto.priceCurrency !== undefined ? { priceCurrency: dto.priceCurrency } : {}),
        ...(dto.costCurrency !== undefined ? { costCurrency: dto.costCurrency } : {}),
        unitOfMeasure: dto.unitOfMeasure,
        reorderPoint: dto.reorderPoint,
        imageUrl: dto.imageUrl,
        ...(dto.isPublishedOnline !== undefined
          ? { isPublishedOnline: dto.isPublishedOnline }
          : {}),
        ...(dto.onlinePrice !== undefined ? { onlinePrice: dto.onlinePrice } : {}),
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'VARIANT_UPDATED',
      entityType: 'productVariant',
      entityId: id,
      afterData: {
        sku: updated.sku,
        ...(dto.isPublishedOnline !== undefined
          ? { isPublishedOnline: dto.isPublishedOnline }
          : {}),
        ...(dto.onlinePrice !== undefined ? { onlinePrice: dto.onlinePrice } : {}),
      },
    });

    return updated;
  }

  async archiveVariant(id: string, actor: UserPayload) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');

    await this.prisma.productVariant.update({
      where: { id },
      data: { isActive: false },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'VARIANT_ARCHIVED',
      entityType: 'productVariant',
      entityId: id,
      afterData: { sku: variant.sku },
    });

    return { id, isActive: false };
  }

  async updateVariantPrices(id: string, dto: UpdatePricesDto, actor: UserPayload) {
    const variant = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');

    const updated = await this.prisma.productVariant.update({
      where: { id },
      data: {
        retailPrice: dto.retailPrice,
        wholesalePrice: dto.wholesalePrice,
        ...(dto.priceCurrency !== undefined ? { priceCurrency: dto.priceCurrency } : {}),
      },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'VARIANT_PRICES_UPDATED',
      entityType: 'productVariant',
      entityId: id,
      beforeData: {
        retailPrice: String(variant.retailPrice),
        wholesalePrice: String(variant.wholesalePrice),
      },
      afterData: {
        retailPrice: dto.retailPrice,
        wholesalePrice: dto.wholesalePrice,
      },
    });

    return updated;
  }

  // ── Barcodes ──────────────────────────────────────────────────────────────

  async addBarcode(variantId: string, dto: AddBarcodeDto, actor: UserPayload) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
    });
    if (!variant) throw new NotFoundException('Variant not found');

    const existing = await this.prisma.productBarcode.findUnique({
      where: { barcode: dto.barcode },
    });
    if (existing) throw new ConflictException('Barcode already exists');

    const barcode = await this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.productBarcode.updateMany({
          where: { variantId },
          data: { isPrimary: false },
        });
      }
      return tx.productBarcode.create({
        data: {
          variantId,
          barcode: dto.barcode,
          isPrimary: dto.isPrimary ?? false,
        },
      });
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BARCODE_ADDED',
      entityType: 'productBarcode',
      entityId: variantId,
      afterData: { barcode: dto.barcode, isPrimary: dto.isPrimary },
    });

    return barcode;
  }

  async removeBarcode(variantId: string, barcode: string, actor: UserPayload) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
    });
    if (!variant) throw new NotFoundException('Variant not found');

    await this.prisma.productBarcode.deleteMany({
      where: { variantId, barcode },
    });

    await this.audit.log({
      actor: { id: actor.sub, email: actor.email },
      action: 'BARCODE_REMOVED',
      entityType: 'productBarcode',
      entityId: variantId,
      afterData: { barcode },
    });

    return { variantId, barcode, removed: true };
  }
}
