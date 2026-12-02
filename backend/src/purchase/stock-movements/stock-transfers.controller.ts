import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { Roles, SuperAdminReadOnly } from 'src/common/auth/role/role.decorator';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import {
  CancelStockTransferDto,
  CreateStockTransferDto,
  FindStockTransfersDto,
} from './dto/stock-movement.dto';
import { StockTransfersService } from './stock-transfers.service';

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.PURCHASING_MANAGER,
  UserRole.PRODUCTION_DIRECTOR,
  UserRole.FINANCIAL_DIRECTOR,
];
const WRITE_ROLES = [
  UserRole.ADMIN,
  UserRole.PURCHASING_MANAGER,
  UserRole.PRODUCTION_DIRECTOR,
];

@Controller('purchase/stock-transfers')
@SuperAdminReadOnly()
@UseGuards(JwtAuthGuard, RoleGuard)
export class StockTransfersController {
  constructor(private readonly transfersService: StockTransfersService) {}

  @Get('destinations')
  @Roles(...READ_ROLES)
  destinations(@Req() req: { user: JwtUser }) {
    return this.transfersService.listDestinations(req.user);
  }

  @Get()
  @Roles(...READ_ROLES)
  list(
    @Req() req: { user: JwtUser },
    @Query() query: FindStockTransfersDto,
  ) {
    return this.transfersService.list(req.user, query);
  }

  @Post()
  @Roles(...WRITE_ROLES)
  dispatch(
    @Body() dto: CreateStockTransferDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.transfersService.dispatch(dto, req.user);
  }

  @Post(':id/receive')
  @Roles(...WRITE_ROLES)
  receive(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.transfersService.receive(id, req.user);
  }

  @Post(':id/cancel')
  @Roles(...WRITE_ROLES)
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelStockTransferDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.transfersService.cancel(id, dto?.reason, req.user);
  }
}
