import {
  IsString,
  IsOptional,
  IsArray,
  ArrayMinSize,
  IsIn,
  ValidateNested,
  Matches,
  MinLength,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/;

// ── Job card intake ───────────────────────────────────────────────────────

export class ConditionNotesDto {
  @ApiPropertyOptional({ enum: ['INTACT', 'CRACKED', 'SHATTERED'] })
  @IsOptional()
  @IsIn(['INTACT', 'CRACKED', 'SHATTERED'])
  screen?: string;

  @ApiPropertyOptional({ enum: ['GOOD', 'SCRATCHED', 'DENTED', 'BROKEN'] })
  @IsOptional()
  @IsIn(['GOOD', 'SCRATCHED', 'DENTED', 'BROKEN'])
  body?: string;

  @ApiPropertyOptional({ enum: ['FUNCTIONAL', 'FAULTY'] })
  @IsOptional()
  @IsIn(['FUNCTIONAL', 'FAULTY'])
  buttons?: string;

  @ApiPropertyOptional({ description: 'Accessories received with the device' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  accessories?: string;

  @ApiPropertyOptional({ description: 'Free-form condition notes' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateRepairJobDto {
  @ApiProperty()
  @IsString()
  customerId: string;

  @ApiProperty()
  @IsString()
  branchId: string;

  @ApiPropertyOptional({ enum: ['ETB', 'USD'], description: 'Repair job billing currency' })
  @IsOptional()
  @IsIn(['ETB', 'USD'])
  currency?: 'ETB' | 'USD';

  @ApiProperty({ example: 'Samsung' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  deviceBrand: string;

  @ApiProperty({ example: 'Galaxy S24' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  deviceModel: string;

  @ApiPropertyOptional({ example: '356789012345678' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  deviceSerial?: string;

  @ApiPropertyOptional({ example: '356789012345678' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  deviceImei?: string;

  @ApiPropertyOptional({ example: 'Black' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  deviceColor?: string;

  @ApiPropertyOptional({ example: '128GB' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  deviceStorage?: string;

  @ApiProperty({ example: 'Screen is cracked and touch is unresponsive' })
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reportedFault: string;

  @ApiPropertyOptional({ type: ConditionNotesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ConditionNotesDto)
  conditionNotes?: ConditionNotesDto;
}

export class UpdateRepairJobDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceBrand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceModel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  deviceSerial?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  deviceImei?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reportedFault?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateNested()
  @Type(() => ConditionNotesDto)
  conditionNotes?: ConditionNotesDto;
}

// ── Diagnosis ─────────────────────────────────────────────────────────────

export class RecordDiagnosisDto {
  @ApiProperty({ example: 'Cracked AMOLED panel — digitizer intact' })
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  diagnosisNotes: string;

  @ApiProperty({ example: '45.00', description: 'Labour charge in decimal string format' })
  @Matches(DECIMAL, { message: 'labourCharge must be a valid decimal' })
  labourCharge: string;

  @ApiPropertyOptional({ description: 'Parts required (pre-diagnosis estimate)' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  partsNotes?: string;
}

// ── Assign technician ─────────────────────────────────────────────────────

export class AssignTechnicianDto {
  @ApiProperty({ description: 'User id of the technician' })
  @IsString()
  technicianId: string;
}

// ── Customer approval ──────────────────────────────────────────────────────

export class CustomerApprovalDto {
  @ApiProperty({ enum: ['APPROVED', 'DECLINED'] })
  @IsIn(['APPROVED', 'DECLINED'])
  decision: string;

  @ApiPropertyOptional({ example: 'Too expensive' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

// ── Parts ─────────────────────────────────────────────────────────────────

export class RepairPartDto {
  @ApiProperty({ description: 'ProductVariant id of the part' })
  @IsString()
  variantId: string;

  @ApiProperty({ example: '1.0000' })
  @Matches(DECIMAL, { message: 'quantity must be a valid decimal' })
  quantity: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class ReservePartsDto {
  @ApiProperty({ type: [RepairPartDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RepairPartDto)
  parts: RepairPartDto[];

  @ApiProperty({ description: 'Warehouse to reserve parts from' })
  @IsString()
  warehouseId: string;
}

export class ConsumePartsDto {
  @ApiProperty({ type: [RepairPartDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RepairPartDto)
  parts: RepairPartDto[];

  @ApiProperty({ description: 'Warehouse parts are taken from' })
  @IsString()
  warehouseId: string;
}

// ── Status updates ─────────────────────────────────────────────────────────

export class UpdateJobStatusDto {
  @ApiProperty({
    enum: [
      'AWAITING_DIAGNOSIS',
      'AWAITING_CUSTOMER_APPROVAL',
      'PARTS_RESERVED',
      'IN_REPAIR',
      'QUALITY_CHECK',
      'READY_FOR_COLLECTION',
      'CANCELLED',
    ],
  })
  @IsIn([
    'AWAITING_DIAGNOSIS',
    'AWAITING_CUSTOMER_APPROVAL',
    'PARTS_RESERVED',
    'IN_REPAIR',
    'QUALITY_CHECK',
    'READY_FOR_COLLECTION',
    'CANCELLED',
  ])
  status: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

// ── Invoice and payment ────────────────────────────────────────────────────

export class CreateRepairInvoiceDto {
  @ApiPropertyOptional({ default: '0.00' })
  @IsOptional()
  @Matches(DECIMAL, { message: 'taxTotal must be a valid decimal' })
  taxTotal?: string;
}

export class RecordRepairPaymentDto {
  @ApiProperty({ enum: ['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'] })
  @IsIn(['CASH', 'CARD', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'])
  method: string;

  @ApiProperty({ example: '150.00' })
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

export class CloseJobDto {
  @ApiPropertyOptional({ description: 'Warranty expiry date as ISO string' })
  @IsOptional()
  @IsDateString()
  warrantyExpiresAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  technicianNotes?: string;
}

