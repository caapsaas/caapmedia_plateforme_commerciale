import {
  Body,
  Controller,
  Param,
  Patch,
  Post,
  Req,
  SetMetadata,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ContactJwtAuthGuard } from '../../common/auth/jwt/contact-jwt.guard';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  CustomerAuth,
  Roles,
  SUPER_ADMIN_READ_ONLY_KEY,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import {
  BatResponseDto,
  DemoteProductionDto,
  MarginDecisionDto,
  OrderRevisionDto,
  PauseOrderDto,
  ReassignStepMachineDto,
  ResumeOrderDto,
  WaiveDepositDto,
} from './dto/order-controls.dto';
import { OrderControlsService } from './order-controls.service';
import { OrderDesignUploadInterceptor } from './order-design-upload.interceptor';

@SuperAdminReadOnly()
@Controller('ecommerce/orders')
export class OrderControlsController {
  constructor(private readonly controls: OrderControlsService) {}

  @Patch(':id/waive-deposit')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR)
  waiveDeposit(
    @Param('id') id: string,
    @Body() dto: WaiveDepositDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.waiveDeposit(id, dto.reason, req.user);
  }

  // Seule écriture commerciale ouverte au Super Admin (bible v3, §3.2).
  @Patch(':id/approve-margin')
  @SetMetadata(SUPER_ADMIN_READ_ONLY_KEY, false)
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.SUPER_ADMIN)
  decideMargin(
    @Param('id') id: string,
    @Body() dto: MarginDecisionDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.decideMargin(id, dto, req.user);
  }

  @Post(':id/bat/submit')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.PRODUCTION_DIRECTOR)
  @UseInterceptors(OrderDesignUploadInterceptor)
  submitBat(
    @Param('id') id: string,
    @UploadedFiles()
    files: { designFiles?: Express.Multer.File[] } | undefined,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.submitBat(id, files?.designFiles?.[0], req.user);
  }

  @Post(':id/bat/staff-response')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.PRODUCTION_DIRECTOR)
  respondToBatAsStaff(
    @Param('id') id: string,
    @Body() dto: BatResponseDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.respondToBatAsStaff(id, dto, req.user);
  }

  @Post(':id/bat/customer-response')
  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  respondToBatAsCustomer(
    @Param('id') id: string,
    @Body() dto: BatResponseDto,
    @Req() req: { user: { id: string } },
  ) {
    return this.controls.respondToBatAsCustomer(id, dto, req.user);
  }

  @Patch(':id/send-revision')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  sendToRevision(
    @Param('id') id: string,
    @Body() dto: OrderRevisionDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.sendToRevision(id, dto.reason, req.user);
  }

  @Patch(':id/resubmit-revision')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.CAISSIER)
  resubmitFromRevision(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.controls.resubmitFromRevision(id, req.user);
  }

  @Patch(':id/production-demote')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  demoteProduction(
    @Param('id') id: string,
    @Body() dto: DemoteProductionDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.demoteProductionStage(id, dto, req.user);
  }

  @Patch(':id/pause')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  pauseOrder(
    @Param('id') id: string,
    @Body() dto: PauseOrderDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.pauseOrder(id, dto, req.user);
  }

  @Patch(':id/resume')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  resumeOrder(
    @Param('id') id: string,
    @Body() dto: ResumeOrderDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.resumeOrder(id, dto, req.user);
  }

  @Patch(':id/reassign-machine')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  reassignMachine(
    @Param('id') id: string,
    @Body() dto: ReassignStepMachineDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.controls.reassignStepMachine(id, dto, req.user);
  }
}
