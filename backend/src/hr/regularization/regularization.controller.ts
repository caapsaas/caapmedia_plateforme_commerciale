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
import { RegularizationStatus } from '@prisma/client';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { AuthenticatedOnly, Roles } from 'src/common/auth/role/role.decorator';
import {
  assertSubsidiaryAccess,
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import { RegularizationService } from './regularization.service';
import {
  CreateRegularizationDto,
  RejectRegularizationDto,
} from './dto/regularization.dto';

@Controller('hr/attendance-regularizations')
@UseGuards(JwtAuthGuard, RoleGuard)
export class RegularizationController {
  constructor(private readonly service: RegularizationService) {}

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
    @Query('status') status?: RegularizationStatus,
  ) {
    const ctx = resolveScopeContext(req.user);
    const subsidiaryId = resolveEffectiveSubsidiaryId(ctx, subsidiaryIdFilter);
    return this.service.findAll(subsidiaryId, status);
  }

  @Post()
  @AuthenticatedOnly()
  create(
    @Body() dto: CreateRegularizationDto,
    @Request() req: { user: JwtUser },
  ) {
    return this.service.create(dto, req.user);
  }

  @Patch(':id/approve')
  @Roles('HR_MANAGER', 'ADMIN')
  async approve(@Param('id') id: string, @Request() req: { user: JwtUser }) {
    const reg = await this.service.findOne(id);
    assertSubsidiaryAccess(reg.subsidiaryId, resolveScopeContext(req.user));
    return this.service.approve(id, req.user.id);
  }

  @Patch(':id/reject')
  @Roles('HR_MANAGER', 'ADMIN')
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectRegularizationDto,
    @Request() req: { user: JwtUser },
  ) {
    const reg = await this.service.findOne(id);
    assertSubsidiaryAccess(reg.subsidiaryId, resolveScopeContext(req.user));
    return this.service.reject(id, dto.rejectionReason, req.user.id);
  }
}
