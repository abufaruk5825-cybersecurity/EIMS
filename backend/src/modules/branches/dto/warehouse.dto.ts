import { IsString, IsOptional, IsBoolean, MinLength, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateWarehouseDto {
  @ApiProperty({ description: 'Branch the warehouse belongs to' })
  @IsString()
  branchId: string;

  @ApiProperty({ example: 'Main Store' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({ description: 'Default warehouse for the branch' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateWarehouseDto {
  @ApiPropertyOptional({ example: 'Main Store' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ description: 'Default warehouse for the branch' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
