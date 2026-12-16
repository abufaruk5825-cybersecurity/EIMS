import { IsString, IsOptional, IsArray, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateRoleDto {
  @ApiProperty({ example: 'STORE_KEEPER' })
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  name: string;

  @ApiPropertyOptional({ example: 'Manages the store room' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiPropertyOptional({ type: [String], description: 'Permission strings' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiPropertyOptional({ type: [String], description: 'Replaces permission set' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}
