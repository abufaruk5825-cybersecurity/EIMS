import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL_QTY = /^\d{1,12}(\.\d{1,4})?$/;

export class TransferItemRequestDto {
  @ApiProperty({ description: 'ProductVariant id' })
  @IsString()
  variantId: string;

  @ApiProperty({ example: '5.0000' })
  @Matches(DECIMAL_QTY, { message: 'requestedQty must be a valid positive decimal' })
  requestedQty: string;
}

export class CreateStockTransferDto {
  @ApiProperty({ description: 'Source warehouse id' })
  @IsString()
  fromWarehouseId: string;

  @ApiProperty({ description: 'Destination warehouse id' })
  @IsString()
  toWarehouseId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [TransferItemRequestDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TransferItemRequestDto)
  items: TransferItemRequestDto[];
}

export class DispatchTransferItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '5.0000' })
  @Matches(DECIMAL_QTY, { message: 'dispatchedQty must be a valid decimal' })
  dispatchedQty: string;
}

export class DispatchStockTransferDto {
  @ApiPropertyOptional({ type: [DispatchTransferItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DispatchTransferItemDto)
  items?: DispatchTransferItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class ReceiveTransferItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '5.0000' })
  @Matches(DECIMAL_QTY, { message: 'receivedQty must be a valid decimal' })
  receivedQty: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  discrepancyNotes?: string;
}

export class ReceiveStockTransferDto {
  @ApiProperty({ type: [ReceiveTransferItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceiveTransferItemDto)
  items: ReceiveTransferItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
