import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ProductsService } from './products.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../audit/audit.service';

const actor = { sub: 'actor-1', email: 'admin@eims.local' } as never;

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: any;
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    prisma = {
      category: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      brand: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      product: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
      },
      productVariant: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      productBarcode: {
        findUnique: jest.fn(),
        create: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(),
    };
    audit = { log: jest.fn().mockResolvedValue(undefined) };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();

    service = moduleRef.get(ProductsService);
  });

  describe('createProduct', () => {
    it('rejects if category does not exist', async () => {
      prisma.category.findUnique.mockResolvedValue(null);
      prisma.brand.findUnique.mockResolvedValue({ id: 'b-1' });
      await expect(
        service.createProduct(
          { categoryId: 'cat-missing', brandId: 'b-1', name: 'Test' } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects if brand does not exist', async () => {
      prisma.category.findUnique.mockResolvedValue({ id: 'c-1' });
      prisma.brand.findUnique.mockResolvedValue(null);
      await expect(
        service.createProduct(
          { categoryId: 'c-1', brandId: 'brand-missing', name: 'Test' } as never,
          actor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates the product and writes an audit log', async () => {
      prisma.category.findUnique.mockResolvedValue({ id: 'c-1' });
      prisma.brand.findUnique.mockResolvedValue({ id: 'b-1' });
      prisma.product.create.mockResolvedValue({
        id: 'p-1',
        name: 'Galaxy A55',
        categoryId: 'c-1',
        brandId: 'b-1',
        isActive: true,
      });

      const product = await service.createProduct(
        { categoryId: 'c-1', brandId: 'b-1', name: 'Galaxy A55' } as never,
        actor,
      );

      expect(product.id).toBe('p-1');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PRODUCT_CREATED' }),
      );
    });

    it('persists optional storefront fields safely with isPublished=false', async () => {
      prisma.category.findUnique.mockResolvedValue({ id: 'c-1' });
      prisma.brand.findUnique.mockResolvedValue({ id: 'b-1' });
      prisma.product.create.mockResolvedValue({ id: 'p-2', name: 'Pixel 9', isPublished: false });

      await service.createProduct(
        {
          categoryId: 'c-1',
          brandId: 'b-1',
          name: 'Pixel 9',
          isPublished: false,
          slug: '  Pixel-9! ',
          shortDescription: '  Flagship phone  ',
          specifications: { RAM: '12GB' },
        },
        actor,
      );

      expect(prisma.product.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: 'Pixel 9',
          isPublished: false,
          publishedAt: null,
          slug: 'pixel-9',
          shortDescription: 'Flagship phone',
          specifications: { RAM: '12GB' },
        }),
      });
    });
  });

  describe('createVariant', () => {
    it('rejects duplicate SKU', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'p-1' });
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'existing-v', sku: 'SKU-001' });
      await expect(
        service.createVariant('p-1', {
          sku: 'SKU-001',
          retailPrice: '100.00',
          wholesalePrice: '80.00',
          costPrice: '60.00',
        } as never, actor),
      ).rejects.toThrow(ConflictException);
    });

    it('creates a variant when SKU is unique', async () => {
      prisma.product.findUnique.mockResolvedValue({ id: 'p-1' });
      prisma.productVariant.findUnique.mockResolvedValue(null);
      prisma.productVariant.create.mockResolvedValue({ id: 'v-1', sku: 'SKU-002' });

      const variant = await service.createVariant('p-1', {
        sku: 'SKU-002',
        retailPrice: '100.00',
        wholesalePrice: '80.00',
        costPrice: '60.00',
      } as never, actor);

      expect(variant.sku).toBe('SKU-002');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'VARIANT_CREATED' }),
      );
    });
  });

  describe('addBarcode', () => {
    it('rejects duplicate barcode', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.productBarcode.findUnique.mockResolvedValue({ barcode: '123456' });
      await expect(
        service.addBarcode('v-1', { barcode: '123456' } as never, actor),
      ).rejects.toThrow(ConflictException);
    });

    it('clears other primary flags when adding a primary barcode', async () => {
      prisma.productVariant.findUnique.mockResolvedValue({ id: 'v-1' });
      prisma.productBarcode.findUnique.mockResolvedValue(null);
      prisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          await fn({
            productBarcode: {
              updateMany: jest.fn().mockResolvedValue({ count: 1 }),
              create: jest.fn().mockResolvedValue({ id: 'bc-1', barcode: '888', isPrimary: true }),
            },
          }),
      );

      const bc = await service.addBarcode(
        'v-1',
        { barcode: '888', isPrimary: true } as never,
        actor,
      );

      expect(bc.isPrimary).toBe(true);
    });
  });

  describe('deleteBrand', () => {
    it('refuses to delete a brand still used by products', async () => {
      prisma.brand.findUnique.mockResolvedValue({ id: 'b-1', name: 'Samsung' });
      prisma.product.count.mockResolvedValue(3);
      await expect(service.deleteBrand('b-1', actor)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('archiveProduct', () => {
    it('throws when product not found', async () => {
      prisma.product.findUnique.mockResolvedValue(null);
      await expect(service.archiveProduct('p-missing', actor)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
