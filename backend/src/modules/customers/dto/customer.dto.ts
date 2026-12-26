import {
  IsString,
  IsEmail,
  IsOptional,
  IsInt,
  IsIn,
  MinLength,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

export class CreateCustomerDto {
  @ApiProperty({ example: 'TechMart Ltd' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ enum: ['RETAIL', 'WHOLESALE', 'BOTH'], default: 'RETAIL' })
  @IsOptional()
  @IsIn(['RETAIL', 'WHOLESALE', 'BOTH'])
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxNumber?: string;

  @ApiPropertyOptional({
    enum: ['RETAIL', 'WHOLESALE', 'TIER_1', 'TIER_2'],
    default: 'RETAIL',
  })
  @IsOptional()
  @IsIn(['RETAIL', 'WHOLESALE', 'TIER_1', 'TIER_2'])
  priceTier?: string;

  @ApiPropertyOptional({ example: '5000.00', description: 'Credit limit (decimal string)' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'creditLimit must be a valid decimal (e.g. 5000.00)' })
  creditLimit?: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Currency of credit limit' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  creditCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  paymentTermDays?: number;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: ['RETAIL', 'WHOLESALE', 'BOTH'] })
  @IsOptional()
  @IsIn(['RETAIL', 'WHOLESALE', 'BOTH'])
  type?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxNumber?: string;

  @ApiPropertyOptional({ enum: ['RETAIL', 'WHOLESALE', 'TIER_1', 'TIER_2'] })
  @IsOptional()
  @IsIn(['RETAIL', 'WHOLESALE', 'TIER_1', 'TIER_2'])
  priceTier?: string;
}

export class UpdateCreditDto {
  @ApiProperty({ example: '10000.00' })
  @Matches(DECIMAL, { message: 'creditLimit must be a valid decimal' })
  creditLimit: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Currency of credit limit' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  creditCurrency?: 'ETB' | 'USD';

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  paymentTermDays?: number;
}

export class UpsertCustomerCreditLimitDto {
  @ApiProperty({ enum: ['ETB', 'USD'], description: 'Currency for this credit limit' })
  @IsIn(['ETB', 'USD'])
  currency: 'ETB' | 'USD';

  @ApiProperty({ example: '25000.00' })
  @Matches(DECIMAL, { message: 'creditLimit must be a valid decimal' })
  creditLimit: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  paymentTermDays?: number;
}
