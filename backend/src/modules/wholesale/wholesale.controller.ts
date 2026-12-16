import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { WholesaleService } from './wholesale.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('wholesale')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'wholesale', version: '1' })
export class WholesaleController {
  constructor(private readonly wholesaleService: WholesaleService) {}

  @Get()
  findAll() {
    return this.wholesaleService.findAll();
  }
}
