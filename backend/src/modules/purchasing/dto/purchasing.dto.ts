import {
  IsString,
  IsOptional,
  IsArray,
  IsIn,
  ArrayMinSize,
  IsDateString,
  ValidateNested,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

export class PurchaseOrderItemDto {
  @ApiProperty({ description: 'ProductVariant id' })
  @IsString()
  variantId: string;

  @ApiProperty({ example: '10.0000' })
  @Matches(DECIMAL, { message: 'orderedQty must be a valid decimal' })
  orderedQty: string;

  @ApiProperty({ example: '220.0000' })
  @Matches(DECIMAL, { message: 'agreedCost must be a valid decimal' })
  agreedCost: string;
}

export class CreatePurchaseOrderDto {
  @ApiProperty()
  @IsString()
  supplierId: string;

  @ApiProperty()
  @IsString()
  branchId: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Purchase order currency (items inherit this currency)' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ description: 'ISO date string' })
  @IsOptional()
  @IsDateString()
  expectedDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [PurchaseOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items: PurchaseOrderItemDto[];
}

export class ReceiveItemDto {
  @ApiProperty({ description: 'ProductVariant id' })
  @IsString()
  variantId: string;

  @ApiProperty({ example: '10.0000' })
  @Matches(DECIMAL, { message: 'acceptedQty must be a valid decimal' })
  acceptedQty: string;

  @ApiPropertyOptional({ example: '0.0000' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'damagedQty must be a valid decimal' })
  damagedQty?: string;

  @ApiPropertyOptional({ description: 'Override unit cost; defaults to PO agreedCost' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'unitCost must be a valid decimal' })
  unitCost?: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Currency of unitCost' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  costCurrency?: 'ETB' | 'USD';
}

export class ReceivePurchaseOrderDto {
  @ApiProperty({ description: 'Warehouse receiving the stock' })
  @IsString()
  warehouseId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [ReceiveItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveItemDto)
  items: ReceiveItemDto[];
}

export class CreateSupplierInvoiceDto {
  @ApiProperty()
  @IsString()
  supplierId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  poId?: string;

  @ApiProperty({ example: 'SUP-INV-2026-001' })
  @IsString()
  @MaxLength(80)
  invoiceRef: string;

  @ApiProperty({ example: '15000.00' })
  @Matches(DECIMAL, { message: 'amount must be a valid decimal' })
  amount: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ description: 'ISO due date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class RecordSupplierPaymentDto {
  @ApiProperty({ example: '5000.00' })
  @Matches(DECIMAL, { message: 'amount must be a valid decimal' })
  amount: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiProperty({ enum: ['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_MONEY', 'OTHER'] })
  @IsIn(['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_MONEY', 'OTHER'])
  method: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;
}

export class SupplierReturnItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '2.0000' })
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal' })
  quantity: string;

  @ApiProperty({ example: '1000.00' })
  @Matches(DECIMAL, { message: 'unitCost must be a valid decimal' })
  unitCost: string;

  @ApiPropertyOptional({ enum: ['ON_HAND', 'DAMAGED'], default: 'ON_HAND' })
  @IsOptional()
  @IsIn(['ON_HAND', 'DAMAGED'])
  fromState?: 'ON_HAND' | 'DAMAGED';
}

export class CreateSupplierReturnDto {
  @ApiProperty()
  @IsString()
  supplierId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  poId?: string;

  @ApiProperty()
  @IsString()
  warehouseId: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'] })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiProperty({ example: 'Defective batch received' })
  @IsString()
  @MaxLength(500)
  reason: string;

  @ApiProperty({ type: [SupplierReturnItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SupplierReturnItemDto)
  items: SupplierReturnItemDto[];
}
