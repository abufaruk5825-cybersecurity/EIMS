import {
  IsString,
  IsOptional,
  IsArray,
  ArrayMinSize,
  IsInt,
  IsIn,
  Min,
  ValidateNested,
  Matches,
  MinLength,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

export class QuotationItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '10.0000' })
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal' })
  quantity: string;

  @ApiPropertyOptional({ description: 'Override unit price (defaults to wholesalePrice)' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'unitPrice must be a valid decimal' })
  unitPrice?: string;

  @ApiPropertyOptional({ default: '0.00' })
  @IsOptional()
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'discountPct must be 0.00–100.00' })
  discountPct?: string;
}

export class CreateQuotationDto {
  @ApiProperty()
  @IsString()
  customerId: string;

  @ApiProperty()
  @IsString()
  branchId: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Quotation currency' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ description: 'ISO date string — quotation expires on this date' })
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiProperty({ type: [QuotationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items: QuotationItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateQuotationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional({ type: [QuotationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items?: QuotationItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ConvertQuotationDto {
  @ApiPropertyOptional({ description: 'Override payment term days for this order' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  paymentTermDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class FulfillOrderDto {
  @ApiProperty()
  @IsString()
  warehouseId: string;

  @ApiPropertyOptional({ description: 'Limit fulfillment to these variants (partial dispatch)' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  variantIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class RecordWholesalePaymentDto {
  @ApiProperty({ enum: ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'] })
  @IsIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'])
  method: string;

  @ApiProperty({ example: '5000.00' })
  @Matches(DECIMAL, { message: 'amount must be a valid decimal' })
  amount: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Must match invoice currency if provided' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class IssueCreditNoteDto {
  @ApiProperty({ example: 'Wrong item delivered' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;

  @ApiProperty({ type: Array })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreditNoteItemDto)
  items: CreditNoteItemDto[];
}

export class CreditNoteItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty()
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal' })
  quantity: string;

  @ApiPropertyOptional({ description: 'Override unit price from invoice' })
  @IsOptional()
  @Matches(DECIMAL)
  unitPrice?: string;
}
