import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserPayload } from '../../common/types/user-payload.type';
import {
  UpsertSettingDto,
  BulkUpsertSettingsDto,
  CreateTaxRateDto,
  UpdateTaxRateDto,
} from './dto/settings.dto';

@ApiTags('settings')
@ApiBearerAuth()
@Controller({ path: 'settings', version: '1' })
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermission('settings:read')
  @ApiOperation({ summary: 'Read all system settings' })
  findAll() {
    return this.settingsService.findAll();
  }

  @Get('tax-rates')
  @RequirePermission('settings:read')
  @ApiOperation({ summary: 'List active tax rates' })
  findAllTaxRates() {
    return this.settingsService.findAllTaxRates();
  }

  @Get(':key')
  @RequirePermission('settings:read')
  @ApiOperation({ summary: 'Get one setting by key' })
  findOne(@Param('key') key: string) {
    return this.settingsService.findOne(key);
  }

  @Post()
  @RequirePermission('settings:edit')
  @ApiOperation({ summary: 'Create or update a single setting' })
  upsert(@Body() dto: UpsertSettingDto, @CurrentUser() actor: UserPayload) {
    return this.settingsService.upsert(dto, actor);
  }

  @Post('bulk')
  @RequirePermission('settings:edit')
  @ApiOperation({ summary: 'Create or update multiple settings at once' })
  bulkUpsert(@Body() dto: BulkUpsertSettingsDto, @CurrentUser() actor: UserPayload) {
    return this.settingsService.bulkUpsert(dto, actor);
  }

  @Post('seed-defaults')
  @RequirePermission('settings:edit')
  @ApiOperation({ summary: 'Seed all default settings (idempotent)' })
  seedDefaults(@CurrentUser() actor: UserPayload) {
    return this.settingsService.seedDefaults(actor);
  }

  @Post('tax-rates')
  @RequirePermission('settings:edit')
  @ApiOperation({ summary: 'Create a tax rate' })
  createTaxRate(@Body() dto: CreateTaxRateDto, @CurrentUser() actor: UserPayload) {
    return this.settingsService.createTaxRate(dto, actor);
  }

  @Patch('tax-rates/:id')
  @RequirePermission('settings:edit')
  @ApiOperation({ summary: 'Update a tax rate' })
  updateTaxRate(
    @Param('id') id: string,
    @Body() dto: UpdateTaxRateDto,
    @CurrentUser() actor: UserPayload,
  ) {
    return this.settingsService.updateTaxRate(id, dto, actor);
  }
}
