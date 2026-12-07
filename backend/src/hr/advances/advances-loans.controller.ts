import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AdvanceLoanStatus } from '@prisma/client';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { AuthenticatedOnly, Roles } from 'src/common/auth/role/role.decorator';
import {
  assertSubsidiaryAccess,
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import { AdvancesLoansService } from './advances-loans.service';
import {
  CreateAdvanceLoanDto,
  DisburseAdvanceLoanDto,
  RejectAdvanceLoanDto,
} from './dto/advance-loan.dto';

@Controller('hr/advances-loans')
@UseGuards(JwtAuthGuard, RoleGuard)
export class AdvancesLoansController {
  constructor(private readonly service: AdvancesLoansService) {}

  @Get('my')
  @AuthenticatedOnly()
  findMy(@Request() req: { user: { id: string } }) {
    return this.service.findMy(req.user.id);
  }

  @Get()
  @Roles('HR_MANAGER', 'FINANCIAL_DIRECTOR', 'ADMIN')
  findAll(
    @Request() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryIdFilter?: string,
    @Query('status') status?: AdvanceLoanStatus,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, subsidiaryIdFilter);
    return this.service.findAll(subsidiaryId, status);
  }

  @Post()
  @AuthenticatedOnly()
  create(@Body() dto: CreateAdvanceLoanDto, @Request() req: { user: JwtUser }) {
    return this.service.create(dto, req.user);
  }

  @Patch(':id/approve')
  @Roles('HR_MANAGER', 'FINANCIAL_DIRECTOR', 'ADMIN')
  async approve(@Param('id') id: string, @Request() req: { user: JwtUser }) {
    const item = await this.service.findOne(id);
    assertSubsidiaryAccess(item.subsidiaryId, resolveScopeContext(req.user));
    return this.service.approve(id, req.user.id);
  }

  @Patch(':id/reject')
  @Roles('HR_MANAGER', 'FINANCIAL_DIRECTOR', 'ADMIN')
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectAdvanceLoanDto,
    @Request() req: { user: JwtUser },
  ) {
    const item = await this.service.findOne(id);
    assertSubsidiaryAccess(item.subsidiaryId, resolveScopeContext(req.user));
    return this.service.reject(id, dto.rejectionReason, req.user.id);
  }

  @Post(':id/disburse')
  @Roles('FINANCIAL_DIRECTOR', 'ADMIN', 'SUPER_ADMIN')
  async disburse(
    @Param('id') id: string,
    @Body() dto: DisburseAdvanceLoanDto,
    @Request() req: { user: JwtUser },
  ) {
    const item = await this.service.findOne(id);
    assertSubsidiaryAccess(item.subsidiaryId, resolveScopeContext(req.user));
    return this.service.disburse(id, dto, req.user.id);
  }

  @Patch(':id/cancel')
  @AuthenticatedOnly()
  cancel(@Param('id') id: string, @Request() req: { user: { id: string } }) {
    return this.service.cancel(id, req.user.id);
  }
}
