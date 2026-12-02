import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SavTicketStatus, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  Roles,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import {
  AdvanceSavTicketDto,
  CreateSavTicketDto,
  RejectSavTicketDto,
} from './dto/sav.dto';
import { SavService } from './sav.service';

@SuperAdminReadOnly()
@Controller('ecommerce/sav')
@UseGuards(JwtAuthGuard, RoleGuard)
export class SavController {
  constructor(private readonly sav: SavService) {}

  @Get()
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findAll(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
    @Query('status') status?: SavTicketStatus,
  ) {
    return this.sav.findAll(req.user, subsidiaryId, status);
  }

  @Get(':id')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findOne(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.sav.findOne(id, req.user);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR, UserRole.COMMERCIAL)
  create(@Body() dto: CreateSavTicketDto, @Req() req: { user: JwtUser }) {
    return this.sav.create(dto, req.user);
  }

  @Patch(':id/advance')
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR, UserRole.COMMERCIAL)
  advance(
    @Param('id') id: string,
    @Body() dto: AdvanceSavTicketDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.sav.advance(id, dto, req.user);
  }

  @Patch(':id/reject')
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  reject(
    @Param('id') id: string,
    @Body() dto: RejectSavTicketDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.sav.reject(id, dto.reason, req.user);
  }
}
