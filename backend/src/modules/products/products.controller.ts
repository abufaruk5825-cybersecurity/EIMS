import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import { PaginationDto } from '../../common/dto/pagination.dto';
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

@ApiTags('products')
@ApiBearerAuth()
@Controller({ path: 'products', version: '1' })
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ── Categories ────────────────────────────────────────────────────────────

  @Get('categories')
  @RequirePermission('products:read')
  @ApiOperation({ summary: 'List all active categories' })
  findAllCategories() {
    return this.productsService.findAllCategories();
  }

  @Post('categories')
  @RequirePermission('products:create')
  @ApiOperation({ summary: 'Create a category' })
  createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.createCategory(dto, actor);
  }

  @Patch('categories/:id')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Update a category' })
  updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.updateCategory(id, dto, actor);
  }

  @Delete('categories/:id')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Soft-delete a category (must have no referenced products)' })
  deleteCategory(
    @Param('id') id: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.deleteCategory(id, actor);
  }

  // ── Brands ────────────────────────────────────────────────────────────────

  @Get('brands')
  @RequirePermission('products:read')
  @ApiOperation({ summary: 'List all active brands' })
  findAllBrands() {
    return this.productsService.findAllBrands();
  }

  @Post('brands')
  @RequirePermission('products:create')
  @ApiOperation({ summary: 'Create a brand' })
  createBrand(
    @Body() dto: CreateBrandDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.createBrand(dto, actor);
  }

  @Patch('brands/:id')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Update a brand' })
  updateBrand(
    @Param('id') id: string,
    @Body() dto: UpdateBrandDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.updateBrand(id, dto, actor);
  }

  @Delete('brands/:id')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Soft-delete a brand (must have no referenced products)' })
  deleteBrand(
    @Param('id') id: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.deleteBrand(id, actor);
  }

  // ── Variants and barcodes ─────────────────────────────────────────────────

  @Patch('variants/:variantId')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Update a product variant' })
  updateVariant(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.updateVariant(variantId, dto, actor);
  }

  @Post('variants/:variantId/archive')
  @RequirePermission('products:archive')
  @ApiOperation({ summary: 'Archive a product variant' })
  archiveVariant(
    @Param('variantId') variantId: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.archiveVariant(variantId, actor);
  }

  @Patch('variants/:variantId/prices')
  @RequirePermission('price-lists:edit')
  @ApiOperation({ summary: 'Update retail and wholesale prices for a variant' })
  updateVariantPrices(
    @Param('variantId') variantId: string,
    @Body() dto: UpdatePricesDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.updateVariantPrices(variantId, dto, actor);
  }

  @Post('variants/:variantId/barcodes')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Add a barcode to a variant' })
  addBarcode(
    @Param('variantId') variantId: string,
    @Body() dto: AddBarcodeDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.addBarcode(variantId, dto, actor);
  }

  @Delete('variants/:variantId/barcodes/:barcode')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Remove a barcode from a variant' })
  removeBarcode(
    @Param('variantId') variantId: string,
    @Param('barcode') barcode: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.removeBarcode(variantId, decodeURIComponent(barcode), actor);
  }

  // ── Products (must come after specific sub-paths) ─────────────────────────

  @Get()
  @RequirePermission('products:read')
  @ApiOperation({ summary: 'List products (paginated, searchable)' })
  findAllProducts(
    @Query() pagination: PaginationDto,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.productsService.findAllProducts(
      pagination,
      search,
      categoryId,
      includeInactive === 'true',
    );
  }

  @Post()
  @RequirePermission('products:create')
  @ApiOperation({ summary: 'Create a product' })
  createProduct(
    @Body() dto: CreateProductDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.createProduct(dto, actor);
  }

  @Get(':id')
  @RequirePermission('products:read')
  @ApiOperation({ summary: 'Product detail with variants and barcodes' })
  findOneProduct(@Param('id') id: string) {
    return this.productsService.findOneProduct(id);
  }

  @Patch(':id')
  @RequirePermission('products:edit')
  @ApiOperation({ summary: 'Update a product' })
  updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.updateProduct(id, dto, actor);
  }

  @Post(':id/archive')
  @RequirePermission('products:archive')
  @ApiOperation({ summary: 'Archive a product' })
  archiveProduct(
    @Param('id') id: string,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.archiveProduct(id, actor);
  }

  @Post(':id/variants')
  @RequirePermission('products:create')
  @ApiOperation({ summary: 'Add a variant to a product' })
  createVariant(
    @Param('id') productId: string,
    @Body() dto: CreateVariantDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.productsService.createVariant(productId, dto, actor);
  }
}
