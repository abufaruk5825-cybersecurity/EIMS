import {
  IsString,
  IsOptional,
  IsInt,
  IsIn,
  IsBoolean,
  IsObject,
  MinLength,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

export class CreateProductDto {
  @ApiProperty()
  @IsString()
  categoryId: string;

  @ApiProperty()
  @IsString()
  brandId: string;

  @ApiProperty({ example: 'Samsung Galaxy A55' })
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name: string;

  @ApiPropertyOptional({ example: 'SM-A556B' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  model?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  warrantyDays?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isSerialTracked?: boolean;

  @ApiPropertyOptional({ description: 'Optional uploaded image URL or storage reference' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional({ default: false, description: 'Publish product on public Online Store' })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ description: 'URL-friendly slug for public storefront' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;

  @ApiPropertyOptional({ description: 'Short summary for storefront cards' })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  shortDescription?: string;

  @ApiPropertyOptional({ description: 'Structured specifications object' })
  @IsOptional()
  @IsObject()
  specifications?: Record<string, unknown>;
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  model?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  warrantyDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isSerialTracked?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Image URL or null to remove' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  @ApiPropertyOptional({ description: 'Publish product on public Online Store' })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ description: 'URL-friendly slug for public storefront' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  slug?: string;

  @ApiPropertyOptional({ description: 'Short summary for storefront cards' })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  shortDescription?: string;

  @ApiPropertyOptional({ description: 'Structured specifications object' })
  @IsOptional()
  specifications?: Record<string, unknown>;
}

export class CreateVariantDto {
  @ApiProperty({ example: 'SAM-A55-128-BLK' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  sku: string;

  @ApiPropertyOptional({ description: 'Variant attributes as a JSON object' })
  @IsOptional()
  attributes?: Record<string, unknown>;

  @ApiProperty({ example: '349.00' })
  @Matches(DECIMAL, { message: 'retailPrice must be a valid decimal (e.g. 349.00)' })
  retailPrice: string;

  @ApiProperty({ example: '299.00' })
  @Matches(DECIMAL, { message: 'wholesalePrice must be a valid decimal' })
  wholesalePrice: string;

  @ApiProperty({ example: '220.00' })
  @Matches(DECIMAL, { message: 'costPrice must be a valid decimal' })
  costPrice: string;

  @ApiPropertyOptional({ default: 'Each' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  unitOfMeasure?: string;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublishedOnline?: boolean;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Currency of retailPrice and wholesalePrice' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  priceCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Currency of costPrice' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  costCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ nullable: true, description: 'Explicit ETB price for Online Store' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'onlinePrice must be a valid decimal' })
  onlinePrice?: string | null;
}

export class UpdateVariantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  sku?: string;

  @ApiPropertyOptional()
  @IsOptional()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DECIMAL, { message: 'retailPrice must be a valid decimal' })
  retailPrice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DECIMAL, { message: 'wholesalePrice must be a valid decimal' })
  wholesalePrice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DECIMAL, { message: 'costPrice must be a valid decimal' })
  costPrice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  unitOfMeasure?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublishedOnline?: boolean;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  priceCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  costCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ nullable: true, description: 'Explicit ETB price for Online Store' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'onlinePrice must be a valid decimal' })
  onlinePrice?: string | null;
}

export class UpdatePricesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DECIMAL, { message: 'retailPrice must be a valid decimal' })
  retailPrice?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DECIMAL, { message: 'wholesalePrice must be a valid decimal' })
  wholesalePrice?: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  priceCurrency?: 'ETB' | 'USD';
}

export class AddBarcodeDto {
  @ApiProperty({ example: '8806094876376' })
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  barcode: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
