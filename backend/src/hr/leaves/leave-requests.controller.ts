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
import { LeaveRequestStatus } from '@prisma/client';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { AuthenticatedOnly, Roles } from 'src/common/auth/role/role.decorator';
import {
  assertSubsidiaryAccess,
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import { LeaveRequestsService } from './leave-requests.service';
import {
  CreateLeaveRequestDto,
  RejectLeaveRequestDto,
} from './dto/leave-request.dto';

@Controller('hr/leave-requests')
@UseGuards(JwtAuthGuard, RoleGuard)
export class LeaveRequestsController {
  constructor(private readonly service: LeaveRequestsService) {}

  @Get('my')
  @AuthenticatedOnly()
  findMy(@Request() req: { user: { id: string } }) {
    return this.service.findMy(req.user.id);
  }

  @Get()
  @Roles('HR_MANAGER', 'ADMIN', 'FINANCIAL_DIRECTOR')
  findAll(
    @Request() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryIdFilter?: string,
    @Query('status') status?: LeaveRequestStatus,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, subsidiaryIdFilter);
    return this.service.findAll(subsidiaryId, status);
  }

  @Post()
  @AuthenticatedOnly()
  create(
    @Body() dto: CreateLeaveRequestDto,
    @Request() req: { user: JwtUser },
  ) {
    return this.service.create(dto, req.user);
  }

  @Patch(':id/approve')
  @Roles('HR_MANAGER', 'ADMIN')
  async approve(@Param('id') id: string, @Request() req: { user: JwtUser }) {
    const reqItem = await this.service.findOne(id);
    assertSubsidiaryAccess(reqItem.subsidiaryId, resolveScopeContext(req.user));
    return this.service.approve(id, req.user.id);
  }

  @Patch(':id/reject')
  @Roles('HR_MANAGER', 'ADMIN')
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectLeaveRequestDto,
    @Request() req: { user: JwtUser },
  ) {
    const reqItem = await this.service.findOne(id);
    assertSubsidiaryAccess(reqItem.subsidiaryId, resolveScopeContext(req.user));
    return this.service.reject(id, dto.rejectionReason, req.user.id);
  }

  @Patch(':id/cancel')
  @AuthenticatedOnly()
  cancel(@Param('id') id: string, @Request() req: { user: { id: string } }) {
    return this.service.cancel(id, req.user.id);
  }
}
