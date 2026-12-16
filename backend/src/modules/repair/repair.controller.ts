import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { RepairService } from './repair.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('repair')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'repair', version: '1' })
export class RepairController {
  constructor(private readonly repairService: RepairService) {}

  @Get()
  findAll() {
    return this.repairService.findAll();
  }
}
