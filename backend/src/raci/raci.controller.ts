import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { RaciProjectStatus, RaciRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../common/auth/jwt/jwt.guard';
import type { JwtUser } from '../common/auth/jwt/jwt-user.interface';
import { Roles } from '../common/auth/role/role.decorator';
import { RoleGuard } from '../common/auth/role/role.guard';
import {
  BulkReassignRaciUserDto,
  CreateRaciMatrixDto,
  CreateRaciProjectDto,
  CreateRaciTemplateDto,
  DecideRaciStepDto,
  DelegateRaciAssignmentDto,
  ReplaceMatrixStepsDto,
  RespondRaciConsultationDto,
  SubmitRaciDeliverableDto,
  UpdateRaciProjectDto,
  UpdateRaciTemplateDto,
} from './dto/raci.dto';
import { RaciService } from './raci.service';

const ALL_STAFF_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.COMMERCIAL,
  UserRole.PURCHASING_MANAGER,
  UserRole.PRODUCTION_DIRECTOR,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.HR_MANAGER,
  UserRole.SECRETARY,
  UserRole.CAISSIER,
];

@Controller('raci')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(...ALL_STAFF_ROLES)
export class RaciController {
  constructor(private readonly raci: RaciService) {}

  @Get('users')
  listAssignableUsers(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.raci.listAssignableUsers(req.user, subsidiaryId);
  }

  @Get('my-cockpit')
  getMyCockpit(
    @Req() req: { user: JwtUser },
    @Query('role') role?: RaciRole | 'ALL',
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.raci.getMyCockpit(req.user, role, subsidiaryId);
  }

  @Get('templates')
  findTemplates(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.raci.findTemplates(req.user, subsidiaryId);
  }

  @Post('templates/bootstrap-defaults')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  async bootstrapDefaults(@Req() req: { user: JwtUser }) {
    await this.raci.ensureDefaultTemplates();
    return this.raci.findTemplates(req.user);
  }

  @Post('templates')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  createTemplate(
    @Body() dto: CreateRaciTemplateDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.createTemplate(dto, req.user);
  }

  @Patch('templates/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdateRaciTemplateDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.updateTemplate(id, dto, req.user);
  }

  @Delete('templates/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  deleteTemplate(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.raci.deleteTemplate(id, req.user);
  }

  @Get('projects')
  findProjects(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
    @Query('status') status?: RaciProjectStatus,
  ) {
    return this.raci.findProjects(req.user, subsidiaryId, status);
  }

  @Post('projects')
  createProject(
    @Body() dto: CreateRaciProjectDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.createProject(dto, req.user);
  }

  @Patch('projects/:id')
  updateProject(
    @Param('id') id: string,
    @Body() dto: UpdateRaciProjectDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.updateProject(id, dto, req.user);
  }

  @Get('matrices')
  findMatrices(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.raci.findMatrices(req.user, subsidiaryId);
  }

  @Get('matrices/export/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Req() req: { user: JwtUser },
    @Res() res: Response,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    const csv = await this.raci.exportMatricesCsv(req.user, subsidiaryId);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="raci-matrices-${new Date().toISOString().split('T')[0]}.csv"`,
    );
    res.send(csv);
  }

  @Get('matrices/by-target/:targetType/:targetId')
  findMatrixByTarget(
    @Param('targetType') targetType: 'PROJECT' | 'ORDER' | 'MEETING',
    @Param('targetId') targetId: string,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.findMatrixByTarget(targetType, targetId, req.user);
  }

  @Get('matrices/:id')
  findMatrix(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.raci.findMatrix(id, req.user);
  }

  @Get('matrices/:id/pdf')
  async exportMatrixPdf(
    @Param('id') id: string,
    @Req() req: { user: JwtUser },
    @Res() res: Response,
  ) {
    const buffer = await this.raci.exportMatrixPdf(id, req.user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="matrice-raci-${id}.pdf"`,
    );
    res.send(buffer);
  }

  @Post('matrices')
  attachMatrix(
    @Body() dto: CreateRaciMatrixDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.createMatrix(dto, req.user);
  }

  @Put('matrices/:id/steps')
  replaceSteps(
    @Param('id') id: string,
    @Body() dto: ReplaceMatrixStepsDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.replaceMatrixSteps(id, dto.steps, req.user);
  }

  @Post('steps/:stepId/submit')
  submitStep(
    @Param('stepId') stepId: string,
    @Body() dto: SubmitRaciDeliverableDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.submitStep(stepId, dto, req.user);
  }

  @Post('steps/:stepId/consult')
  respondConsultation(
    @Param('stepId') stepId: string,
    @Body() dto: RespondRaciConsultationDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.respondConsultation(stepId, dto, req.user);
  }

  @Post('steps/:stepId/decide')
  decideStep(
    @Param('stepId') stepId: string,
    @Body() dto: DecideRaciStepDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.decideStep(stepId, dto, req.user);
  }

  @Patch('assignments/:assignmentId/delegate')
  delegateAssignment(
    @Param('assignmentId') assignmentId: string,
    @Body() dto: DelegateRaciAssignmentDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.delegateAssignment(assignmentId, dto, req.user);
  }

  @Post('reassign-user')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HR_MANAGER)
  bulkReassignUser(
    @Body() dto: BulkReassignRaciUserDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.raci.bulkReassignUser(dto, req.user);
  }

  @Post('escalate-overdue')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)
  triggerEscalation() {
    return this.raci.escalateOverdueSteps();
  }
}
