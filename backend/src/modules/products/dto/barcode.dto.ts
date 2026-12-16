import { IsString, IsOptional, IsBoolean, MinLength, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddBarcodeDto {
  @ApiProperty({ example: '8901234567890' })
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  barcode: string;

  @ApiPropertyOptional({ description: 'Mark this barcode as the primary scan code' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
