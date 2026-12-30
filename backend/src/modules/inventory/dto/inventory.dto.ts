import {
  IsString,
  IsOptional,
  IsInt,
  IsArray,
  ValidateNested,
  Matches,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

export class CreateAdjustmentDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty()
  @IsString()
  warehouseId: string;

  @ApiProperty({
    example: '10.0000',
    description: 'Positive = add, negative = remove',
  })
  @Matches(/^-?\d{1,12}(\.\d{1,4})?$/, {
    message: 'quantity must be a valid signed decimal',
  })
  quantity: string;

  @ApiProperty({ example: 'DAMAGE_CORRECTION' })
  @IsString()
  @MaxLength(60)
  reasonCode: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class StartStockCountDto {
  @ApiProperty()
  @IsString()
  warehouseId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class StockCountItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '15.0000' })
  @Matches(DECIMAL, { message: 'countedQty must be a valid decimal' })
  countedQty: string;
}

export class SubmitCountItemsDto {
  @ApiProperty({ type: [StockCountItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockCountItemDto)
  items: StockCountItemDto[];
}

export class StockMovementFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  warehouseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  movementType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string; // ISO date

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string; // ISO date

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

