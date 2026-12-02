import {
  MeetingReportsService,
  MEETING_REPORT_MAX_SIZE,
  MEETING_REPORT_TYPES,
} from './meeting-reports.service';
import type { Request } from 'express';
import { secretariatDestination } from '../common/utils/document-storage';
import {
  Controller,
  Post,
  Body,
  Patch,
  Delete,
  Get,
  Param,
  Req,
  UseGuards,
  Query,
  UsePipes,
  ValidationPipe,
  UseInterceptors,
  BadRequestException,
  UploadedFile, // Gardé pour la compatibilité de l'update
  UploadedFiles, // Ajouté pour la création
} from '@nestjs/common';
import {
  FileFieldsInterceptor,
  FileInterceptor,
} from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { SecretariatService } from './secretariat.service';
import { withDocumentFile } from './company-document-file';
import { JwtAuthGuard } from '../../src/common/auth/jwt/jwt.guard';
import { RoleGuard } from '../common/auth/role/role.guard';
import { SubsidiaryGuard } from '../common/auth/subsidiary/subsidiary.guard';
import { Roles, SuperAdminReadOnly } from '../common/auth/role/role.decorator';
import { UserRole } from '@prisma/client';
import { CreateCompanyDocumentDto } from './dto/create-company-document.dto';
import { UpdateCompanyDocumentDto } from './dto/update-company-document.dto';
import { SearchCompanyDocumentsDto } from './dto/search-company-documents.dto';
import { PaginationQueryDto } from '../common/pagination/dto/pagination-query.dto';
import {
  ConvertDecisionToTaskDto,
  CreateMeetingDto,
  SendMeetingInvitationsDto,
  UpdateMeetingAttendanceDto,
  UpdateMeetingDto,
  SearchMeetingsDto,
} from './dto/meeting.dto';
import {
  CreateSecretariatTaskDto,
  UpdateSecretariatTaskDto,
  SearchSecretariatTasksDto,
} from './dto/task.dto';
import { resolveScopeContext } from '../common/utils/subsidiary-scope';

@Controller('secretariat')
@SuperAdminReadOnly()
@UseGuards(JwtAuthGuard, RoleGuard, SubsidiaryGuard)
export class SecretariatController {
  constructor(
    private readonly secretariatService: SecretariatService,
    private readonly meetingReports: MeetingReportsService,
  ) {}

  // Endpoints pour CompanyDocument
  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('documents')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO
  @UseInterceptors(
    FileFieldsInterceptor([{ name: 'file', maxCount: 1 }], {
      storage: diskStorage({
        destination: secretariatDestination, // Consistent path with orders module
        filename: (_req, file, cb) => {
          const randomName = Array(32)
            .fill(null)
            .map(() => Math.round(Math.random() * 16).toString(16))
            .join(''); // Random name from orders module
          cb(null, `${randomName}${extname(file.originalname)}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (
          !file.originalname.match(/\.(pdf|doc|docx|xlsx|xls|jpg|png|txt)$/)
        ) {
          return cb(
            new BadRequestException(
              'Seuls les fichiers PDF, DOC, DOCX, XLSX, XLS, JPG, PNG, TXT sont autorisés.',
            ),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
    }),
  )
  async createCompanyDocument(
    @UploadedFiles() files: { file?: Express.Multer.File[] },
    @Body() dto: CreateCompanyDocumentDto, // Parse les champs texte (subsidiaryId, etc.)
    @Req() req: Request,
  ) {
    const file = files?.file?.[0];
    if (!file) {
      throw new BadRequestException(
        'Un fichier est requis pour créer le document',
      );
    }
    // Passer le fichier et le DTO au service
    return withDocumentFile(file, () =>
      this.secretariatService.createCompanyDocument(dto, req.user, file),
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Patch('documents/:id')
  @UsePipes(new ValidationPipe({ transform: true }))
  @UseInterceptors(
    FileInterceptor('file', {
      // Permet la mise à jour optionnelle du fichier
      storage: diskStorage({
        destination: secretariatDestination, // Consistent path
        filename: (_req, file, cb) => {
          const uniqueSuffix =
            Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(
            null,
            `${file.fieldname}-${uniqueSuffix}${extname(file.originalname)}`,
          );
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (
          !file.originalname.match(/\.(pdf|doc|docx|xlsx|xls|jpg|png|txt)$/)
        ) {
          return cb(
            new BadRequestException(
              'Seuls PDF, DOC, DOCX, JPG, PNG, TXT autorisés',
            ),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
    }),
  )
  async updateCompanyDocument(
    @Param('id') id: string,
    @Body() dto: UpdateCompanyDocumentDto,
    @Req() req: Request,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    // Passer le DTO et le fichier (s'il existe) au service
    return withDocumentFile(file, () =>
      this.secretariatService.updateCompanyDocument(id, dto, req.user, file),
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('documents/:id/versions')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: secretariatDestination,
        filename: (_req, file, cb) => {
          const uniqueSuffix =
            Date.now() + '-' + Math.round(Math.random() * 1e9);
          cb(null, `v-${uniqueSuffix}${extname(file.originalname)}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        if (
          !file.originalname.match(/\.(pdf|doc|docx|xlsx|xls|jpg|png|txt)$/)
        ) {
          return cb(
            new BadRequestException(
              'Seuls PDF, DOC, DOCX, XLSX, XLS, JPG, PNG, TXT autorisés',
            ),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async addDocumentVersion(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UpdateCompanyDocumentDto,
    @Req() req: Request,
  ) {
    return withDocumentFile(file, () =>
      this.secretariatService.addDocumentVersion(
        id,
        file,
        dto.changeNote,
        req.user,
      ),
    );
  }

  @Roles(
    UserRole.SECRETARY,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.HR_MANAGER,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  )
  @Get('documents/:id/versions')
  async getDocumentVersions(@Param('id') id: string, @Req() req: Request) {
    return this.secretariatService.getDocumentVersions(id, req.user);
  }

  @Roles(
    UserRole.SECRETARY,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.HR_MANAGER,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  )
  @Get('documents/vault')
  async getVaultDocuments(
    @Query() query: SearchCompanyDocumentsDto,
    @Req() req: Request,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.searchCompanyDocuments(query, ctx, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Delete('documents/:id')
  async deleteCompanyDocument(@Param('id') id: string, @Req() req: Request) {
    return this.secretariatService.deleteCompanyDocument(id, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Patch('documents/:id/archive')
  async archiveCompanyDocument(@Param('id') id: string, @Req() req: Request) {
    return this.secretariatService.archiveCompanyDocument(id, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('documents')
  async getAllCompanyDocuments(
    @Req() req: Request,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.getAllCompanyDocuments(
      ctx,
      paginationQuery,
      req.user,
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('documents/search')
  async searchCompanyDocuments(
    @Query() query: SearchCompanyDocumentsDto,
    @Req() req: Request,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.searchCompanyDocuments(query, ctx, req.user);
  }

  // Endpoints for Meeting
  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (ex. subsidiaryId requis, participantIds array optionnel)
  async createMeeting(@Body() dto: CreateMeetingDto, @Req() req: Request) {
    return this.secretariatService.createMeeting(dto, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Patch('meetings/:id')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (participantIds optionnel pour mise à jour)
  async updateMeeting(
    @Param('id') id: string,
    @Body() dto: UpdateMeetingDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.updateMeeting(id, dto, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Delete('meetings/:id')
  async deleteMeeting(@Param('id') id: string, @Req() req: Request) {
    return this.secretariatService.deleteMeeting(id, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('meetings')
  async getAllMeetings(
    @Req() req: Request,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.getAllMeetings(ctx, paginationQuery);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('meetings/search')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (title, meetingDate optionnels)
  async searchMeetings(@Query() query: SearchMeetingsDto, @Req() req: Request) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.searchMeetings(query, ctx);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/complete')
  async completeMeeting(@Param('id') id: string, @Req() req: Request) {
    return this.meetingReports.complete(id, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/lock-pv')
  async lockMeetingPv(@Param('id') id: string, @Req() req: Request) {
    return this.meetingReports.lockPv(
      id,
      req.user as Request['user'] & { id: string },
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/invite')
  async sendMeetingInvitations(
    @Param('id') id: string,
    @Body() dto: SendMeetingInvitationsDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.resendMeetingInvitations(
      id,
      req.user,
      dto?.employeeIds,
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Patch('meetings/:id/attendance')
  async updateMeetingAttendance(
    @Param('id') id: string,
    @Body() dto: UpdateMeetingAttendanceDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.updateMeetingAttendance(id, dto, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/decisions/:decisionId/convert-task')
  async convertDecisionToTask(
    @Param('id') id: string,
    @Param('decisionId') decisionId: string,
    @Body() dto: ConvertDecisionToTaskDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.convertDecisionToTask(
      id,
      decisionId,
      dto,
      req.user,
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/report')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MEETING_REPORT_MAX_SIZE,
        files: 1,
        fields: 0,
        parts: 2,
      },
      fileFilter: (_req, file, callback) => {
        const mime =
          MEETING_REPORT_TYPES[extname(file.originalname).toLowerCase()];
        if (!mime || mime !== file.mimetype) {
          return callback(
            new BadRequestException('Formats autorisés : PDF, DOC et DOCX.'),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async uploadMeetingReport(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    return this.meetingReports.upload(id, file, req.user);
  }

  // Nouveaux endpoints pour gérer les participants individuellement
  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('meetings/:id/participants/:employeeId')
  async addParticipantToMeeting(
    @Param('id') id: string,
    @Param('employeeId') employeeId: string,
    @Req() req: Request,
  ) {
    return this.secretariatService.addParticipantToMeeting(
      id,
      employeeId,
      req.user,
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Delete('meetings/:id/participants/:employeeId')
  async removeParticipantFromMeeting(
    @Param('id') id: string,
    @Param('employeeId') employeeId: string,
    @Req() req: Request,
  ) {
    return this.secretariatService.removeParticipantFromMeeting(
      id,
      employeeId,
      req.user,
    );
  }

  // Endpoints for SecretariatTask
  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Post('tasks')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (ex. subsidiaryId requis, assignedToId optionnel)
  async createSecretariatTask(
    @Body() dto: CreateSecretariatTaskDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.createSecretariatTask(dto, req.user);
  }

  @Roles(
    UserRole.SECRETARY,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.PURCHASING_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.HR_MANAGER,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  )
  @Patch('tasks/:id')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (assignedToId optionnel pour mise à jour)
  async updateSecretariatTask(
    @Param('id') id: string,
    @Body() dto: UpdateSecretariatTaskDto,
    @Req() req: Request,
  ) {
    return this.secretariatService.updateSecretariatTask(id, dto, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Delete('tasks/:id')
  async deleteSecretariatTask(@Param('id') id: string, @Req() req: Request) {
    return this.secretariatService.deleteSecretariatTask(id, req.user);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('employees')
  getStaffDirectory(@Req() req: Request) {
    return this.secretariatService.getStaffDirectory(
      resolveScopeContext(req.user),
    );
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('tasks')
  async getAllSecretariatTasks(
    @Req() req: Request,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.getAllSecretariatTasks(ctx, paginationQuery);
  }

  @Roles(UserRole.SECRETARY, UserRole.ADMIN)
  @Get('tasks/search')
  @UsePipes(new ValidationPipe({ transform: true })) // Validation auto du DTO (title, status, dueDate optionnels)
  async searchSecretariatTasks(
    @Query() query: SearchSecretariatTasksDto,
    @Req() req: Request,
  ) {
    const ctx = resolveScopeContext(req.user);
    return this.secretariatService.searchSecretariatTasks(query, ctx);
  }
}
