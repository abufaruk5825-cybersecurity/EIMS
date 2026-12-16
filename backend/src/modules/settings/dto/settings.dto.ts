import {
  IsString,
  IsOptional,
  IsArray,
  IsBoolean,
  IsIn,
  ValidateNested,
  Matches,
  MaxLength,
  MinLength,
  IsNumber,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class UpsertSettingDto {
  @ApiProperty({ example: 'currency', description: 'Settings key' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  key: string;

  @ApiProperty({ example: 'GHS', description: 'Setting value' })
  @IsString()
  @MaxLength(500)
  value: string;

  @ApiPropertyOptional({ default: 'string' })
  @IsOptional()
  @IsIn(['string', 'number', 'boolean', 'json'])
  dataType?: string;
}

export class BulkUpsertSettingsDto {
  @ApiProperty({ type: [UpsertSettingDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpsertSettingDto)
  settings: UpsertSettingDto[];
}

export class CreateTaxRateDto {
  @ApiProperty({ example: 'Standard VAT' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiProperty({ example: 0.18, description: 'Rate as a decimal (0.18 = 18%)' })
  @IsNumber()
  @Min(0)
  @Max(1)
  rate: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isInclusive?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateTaxRateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  rate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isInclusive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
