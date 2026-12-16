import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PurchasingService } from './purchasing.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('purchasing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'purchasing', version: '1' })
export class PurchasingController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  findAll() {
    return this.purchasingService.findAll();
  }
}
