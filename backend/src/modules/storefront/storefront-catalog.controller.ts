import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/require-permission.decorator';
import { StorefrontCatalogService } from './storefront-catalog.service';

@ApiTags('storefront-catalog')
@Public()
@Controller({ path: 'store/catalog', version: '1' })
export class StorefrontCatalogController {
  constructor(private readonly catalogService: StorefrontCatalogService) {}

  @Get('meta')
  @ApiOperation({ summary: 'Public storefront config, active published categories, and brands' })
  meta() {
    return this.catalogService.getMeta();
  }

  @Get('products')
  @ApiOperation({ summary: 'Search and filter published online products (read-only, no cost/wholesale data)' })
  listProducts(
    @Query('q') q?: string,
    @Query('categoryId') categoryId?: string,
    @Query('brandId') brandId?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('inStockOnly') inStockOnly?: string,
    @Query('sort') sort?: 'featured' | 'newest' | 'price_asc' | 'price_desc' | 'name_asc',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalogService.listProducts({
      q: q?.trim() || undefined,
      categoryId: categoryId || undefined,
      brandId: brandId || undefined,
      minPrice: minPrice !== undefined && minPrice !== '' ? Number(minPrice) : undefined,
      maxPrice: maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : undefined,
      inStockOnly: inStockOnly === 'true',
      sort,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 12,
    });
  }

  @Get('products/:slugOrId')
  @ApiOperation({ summary: 'Public product detail with specs, images, variants, and online stock' })
  getProduct(@Param('slugOrId') slugOrId: string) {
    return this.catalogService.getProductDetail(slugOrId);
  }
}
