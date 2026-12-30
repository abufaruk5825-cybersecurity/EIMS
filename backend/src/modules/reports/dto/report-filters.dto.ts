import {
  IsString,
  IsOptional,
  IsDateString,
  IsIn,
  IsBoolean,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export const MAX_REPORT_PAGE_LIMIT = 500;

export class DateRangeDto {
  @ApiPropertyOptional({ description: 'ISO date string inclusive start (UTC)', example: '2026-01-01' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'ISO date string inclusive end (UTC)', example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class SalesReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cashierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() customerId?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class WholesaleReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE']) status?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class RepairReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() technicianId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() status?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class PurchaseReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() supplierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['DRAFT','SUBMITTED','APPROVED','PARTIALLY_RECEIVED','RECEIVED','CLOSED','CANCELLED']) status?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class InventoryReportFilterDto {
  @ApiPropertyOptional() @IsOptional() @IsString() warehouseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() lowStockOnly?: boolean;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 100, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class StockMovementReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() variantId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() warehouseId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() movementType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sourceType?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 100, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class CustomerReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() type?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class SupplierReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

export class AuditReportFilterDto extends DateRangeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() actorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() action?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: MAX_REPORT_PAGE_LIMIT }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(MAX_REPORT_PAGE_LIMIT) limit?: number;
}

