import {
  IsString,
  IsOptional,
  IsArray,
  ArrayMinSize,
  IsIn,
  ValidateNested,
  Matches,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;
const PRICE = /^\d{1,12}(\.\d{1,4})?$/;

export class SaleItemDto {
  @ApiProperty({ description: 'ProductVariant id' })
  @IsString()
  variantId: string;

  @ApiProperty({ example: '2.0000' })
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal (e.g. 2.0000)' })
  quantity: string;

  /**
   * Optional override price (requires price-override permission on backend).
   * When omitted the backend uses the product's retail price.
   */
  @ApiPropertyOptional({ example: '299.00' })
  @IsOptional()
  @Matches(PRICE, { message: 'unitPrice must be a valid decimal' })
  unitPrice?: string;

  /** Discount percentage on this line (0–100). Backend validates threshold. */
  @ApiPropertyOptional({ example: '5.00' })
  @IsOptional()
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'discountPct must be 0.00–100.00' })
  discountPct?: string;
}

export class SalePaymentDto {
  @ApiProperty({ enum: ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'] })
  @IsIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'])
  method: string;

  @ApiProperty({ example: '350.00' })
  @Matches(DECIMAL, { message: 'amount must be a valid decimal' })
  amount: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Must match sale currency if provided' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ description: 'Card/transfer reference' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class CreateSaleDto {
  @ApiProperty()
  @IsString()
  branchId: string;

  @ApiProperty({ description: 'Default warehouse for stock deduction' })
  @IsString()
  warehouseId: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Transaction currency (required for new multi-currency sales)' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ description: 'Customer id; omit for walk-in sale' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiProperty({ type: [SaleItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaleItemDto)
  items: SaleItemDto[];

  @ApiProperty({ type: [SalePaymentDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalePaymentDto)
  payments: SalePaymentDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class VoidSaleDto {
  @ApiProperty({ example: 'Customer changed mind' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}

export class ReturnItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '1.0000' })
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal' })
  quantity: string;

  @ApiProperty({ enum: ['RESALEABLE', 'DAMAGED', 'QUARANTINE'] })
  @IsIn(['RESALEABLE', 'DAMAGED', 'QUARANTINE'])
  condition: string;
}

export class CreateReturnDto {
  @ApiProperty({ description: 'Original sale id' })
  @IsString()
  saleId: string;

  @ApiProperty({ type: [ReturnItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items: ReturnItemDto[];

  @ApiProperty({ example: 'Faulty screen' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;

  @ApiPropertyOptional({ enum: ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'] })
  @IsOptional()
  @IsIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'])
  refundMethod?: string;
}

