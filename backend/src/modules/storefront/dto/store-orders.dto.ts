import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Matches,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL_QTY = /^\d{1,12}(\.\d{1,4})?$/;

export class CartItemDto {
  @ApiProperty()
  @IsString()
  variantId: string;

  @ApiProperty({ example: '1' })
  @Matches(DECIMAL_QTY, { message: 'quantity must be a valid positive number' })
  quantity: string;
}

export class ShippingAddressDto {
  @ApiProperty({ example: 'Abebe Kebede' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName: string;

  @ApiProperty({ example: '+251911234567' })
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone: string;

  @ApiProperty({ example: 'Addis Ababa' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  region: string;

  @ApiProperty({ example: 'Addis Ababa' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  subCity?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(240)
  streetAddress: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CheckoutDto {
  @ApiProperty({ enum: ['DELIVERY', 'STORE_PICKUP'] })
  @IsIn(['DELIVERY', 'STORE_PICKUP'])
  deliveryMethod: 'DELIVERY' | 'STORE_PICKUP';

  @ApiProperty({ enum: ['CHAPA', 'TELEBIRR', 'BANK_TRANSFER', 'CASH_ON_DELIVERY'] })
  @IsIn(['CHAPA', 'TELEBIRR', 'BANK_TRANSFER', 'CASH_ON_DELIVERY'])
  paymentMethod: 'CHAPA' | 'TELEBIRR' | 'BANK_TRANSFER' | 'CASH_ON_DELIVERY';

  @ApiPropertyOptional({ description: 'Required for guest delivery/pickup orders' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  guestName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  guestEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  guestPhone?: string;

  @ApiPropertyOptional({ type: ShippingAddressDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress?: ShippingAddressDto;

  @ApiPropertyOptional({ type: [CartItemDto], description: 'Optional explicit items if not using server cart' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items?: CartItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customerNotes?: string;
}

export class CancelOnlineOrderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class VerifyOnlinePaymentDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision: 'APPROVE' | 'REJECT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpdateOnlineOrderStatusDto {
  @ApiProperty({
    enum: [
      'CONFIRMED',
      'PROCESSING',
      'READY_FOR_PICKUP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
      'CANCELLED',
    ],
  })
  @IsIn([
    'CONFIRMED',
    'PROCESSING',
    'READY_FOR_PICKUP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ])
  status: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CreateOnlineRefundDto {
  @ApiProperty({ example: '1500.00' })
  @Matches(DECIMAL_QTY, { message: 'amount must be a valid positive number' })
  amount: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerRefundRef?: string;

  @ApiPropertyOptional({ enum: ['NONE', 'RESALEABLE', 'DAMAGED'] })
  @IsOptional()
  @IsIn(['NONE', 'RESALEABLE', 'DAMAGED'])
  restockCondition?: 'NONE' | 'RESALEABLE' | 'DAMAGED';
}

export class InitiateChapaPaymentDto {
  @ApiProperty({ example: 'ONL-000001' })
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  orderNumber: string;

  @ApiProperty({ example: 'A1B2C3D4E5F6' })
  @IsString()
  @MinLength(4)
  @MaxLength(40)
  trackingCode: string;
}
