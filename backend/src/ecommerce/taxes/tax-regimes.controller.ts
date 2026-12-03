import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import {
  AuthenticatedOnly,
  Roles,
} from '../../common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { CreateTaxRegimeDto, UpdateTaxRegimeDto } from './dto/tax-regime.dto';
import { TaxRegimesService } from './tax-regimes.service';

@Controller('ecommerce/tax-regimes')
@UseGuards(JwtAuthGuard, RoleGuard)
export class TaxRegimesController {
  constructor(private readonly regimes: TaxRegimesService) {}

  @AuthenticatedOnly()
  @Get()
  findAll() {
    return this.regimes.findAll();
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Body() dto: CreateTaxRegimeDto) {
    return this.regimes.create(dto);
  }

  @Patch(':code')
  @Roles(UserRole.ADMIN)
  update(@Param('code') code: string, @Body() dto: UpdateTaxRegimeDto) {
    return this.regimes.update(code, dto);
  }
}
