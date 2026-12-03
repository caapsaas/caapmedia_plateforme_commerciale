import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { CashRemittanceService } from './cash-remittance.service';
import { CreateCashRemittanceDto } from './dto/create-cash-remittance.dto';
import { ReceiveCashRemittanceDto } from './dto/receive-cash-remittance.dto';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import {
  CurrentUser,
  Roles,
  SuperAdminReadOnly,
} from 'src/common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';

@SuperAdminReadOnly()
@UseGuards(JwtAuthGuard, RoleGuard)
@Controller('finance/cash-remittances')
export class CashRemittanceController {
  constructor(private readonly cashRemittanceService: CashRemittanceService) {}

  @Post()
  @Roles(UserRole.CAISSIER, UserRole.ADMIN)
  create(@Body() dto: CreateCashRemittanceDto, @CurrentUser() user: JwtUser) {
    return this.cashRemittanceService.create(dto, user);
  }

  @Get('source-accounts')
  @Roles(UserRole.CAISSIER, UserRole.ADMIN)
  findSourceAccounts(@CurrentUser() user: JwtUser) {
    return this.cashRemittanceService.findSourceAccounts(user);
  }

  @Get('available-receipts')
  @Roles(UserRole.CAISSIER, UserRole.ADMIN)
  findAvailableReceipts(@CurrentUser() user: JwtUser) {
    return this.cashRemittanceService.findAvailableReceipts(user);
  }

  @Get()
  @Roles(
    UserRole.CAISSIER,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.ADMIN,
    UserRole.SUPER_ADMIN,
  )
  findAll(@CurrentUser() user: JwtUser) {
    return this.cashRemittanceService.findAll(user);
  }

  @Patch(':id/receive')
  @Roles(UserRole.FINANCIAL_DIRECTOR, UserRole.ADMIN)
  receive(
    @Param('id') id: string,
    @Body() dto: ReceiveCashRemittanceDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.cashRemittanceService.receive(id, dto, user);
  }

  @Patch(':id/reject')
  @Roles(UserRole.FINANCIAL_DIRECTOR, UserRole.ADMIN)
  reject(
    @Param('id') id: string,
    @Body() dto: { reason?: string },
    @CurrentUser() user: JwtUser,
  ) {
    return this.cashRemittanceService.reject(id, dto?.reason, user);
  }
}
