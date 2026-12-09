import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { Roles } from 'src/common/auth/role/role.decorator';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { MaterialNeedsService } from './material-needs.service';

@UseGuards(JwtAuthGuard, RoleGuard)
@Controller('purchasing/material-needs')
export class MaterialNeedsController {
  constructor(private readonly materialNeeds: MaterialNeedsService) {}

  @Get('shortages')
  @Roles(
    UserRole.PURCHASING_MANAGER,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.SUPER_ADMIN,
  )
  shortages(@Req() req: { user: JwtUser }) {
    return this.materialNeeds.shortages(req.user.subsidiaryId);
  }

  @Get('orders/:orderId')
  @Roles(
    UserRole.PURCHASING_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.SUPER_ADMIN,
  )
  forOrder(@Param('orderId') orderId: string, @Req() req: { user: JwtUser }) {
    return this.materialNeeds.forOrder(orderId, req.user.subsidiaryId);
  }
}
