import {
  IsString,
  IsOptional,
  IsInt,
  IsObject,
  MinLength,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Prices travel as strings to preserve decimal precision end to end.
const DECIMAL_PATTERN = /^\d{1,12}(\.\d{1,4})?$/;

export class CreateVariantDto {
  @ApiProperty({ description: 'Product this variant belongs to' })
  @IsString()
  productId: string;

  @ApiProperty({ example: 'SMX200-BLK-128' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  sku: string;

  @ApiPropertyOptional({
    example: { color: 'Black', storage: '128GB' },
    description: 'Variant attribute map',
  })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiProperty({ example: '799.99', description: 'Decimal string' })
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'retailPrice must be a decimal string' })
  retailPrice: string;

  @ApiProperty({ example: '719.99', description: 'Decimal string' })
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'wholesalePrice must be a decimal string' })
  wholesalePrice: string;

  @ApiProperty({ example: '610.00', description: 'Decimal string' })
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'costPrice must be a decimal string' })
  costPrice: string;

  @ApiPropertyOptional({ default: 'Each' })
  @IsOptional()
  @IsString()
  unitOfMeasure?: string;

  @ApiPropertyOptional({ description: 'Low-stock threshold' })
  @IsOptional()
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdateVariantDto {
  @ApiPropertyOptional({ example: 'SMX200-BLK-128' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  sku?: string;

  @ApiPropertyOptional({
    example: { color: 'Black', storage: '128GB' },
    description: 'Variant attribute map',
  })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional({ example: '799.99', description: 'Decimal string' })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'retailPrice must be a decimal string' })
  retailPrice?: string;

  @ApiPropertyOptional({ example: '719.99', description: 'Decimal string' })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'wholesalePrice must be a decimal string' })
  wholesalePrice?: string;

  @ApiPropertyOptional({ example: '610.00', description: 'Decimal string' })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'costPrice must be a decimal string' })
  costPrice?: string;

  @ApiPropertyOptional({ default: 'Each' })
  @IsOptional()
  @IsString()
  unitOfMeasure?: string;

  @ApiPropertyOptional({ description: 'Low-stock threshold' })
  @IsOptional()
  @IsInt()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdatePricesDto {
  @ApiPropertyOptional({ example: '799.99', description: 'Decimal string' })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'retailPrice must be a decimal string' })
  retailPrice?: string;

  @ApiPropertyOptional({ example: '719.99', description: 'Decimal string' })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, { message: 'wholesalePrice must be a decimal string' })
  wholesalePrice?: string;
}
