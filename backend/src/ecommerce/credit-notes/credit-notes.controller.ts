import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  Roles,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import {
  ApproveCreditNoteDto,
  CreateCreditNoteDto,
  FindCreditNotesDto,
} from './dto/credit-note.dto';
import { CreditNotePdfService } from './credit-note-pdf.service';
import { CreditNotesService } from './credit-notes.service';

@SuperAdminReadOnly()
@Controller('ecommerce/credit-notes')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(
  UserRole.ADMIN,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.CAISSIER,
  UserRole.COMMERCIAL,
)
export class CreditNotesController {
  constructor(
    private readonly creditNotes: CreditNotesService,
    private readonly pdf: CreditNotePdfService,
  ) {}

  @Post()
  @Roles(
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.COMMERCIAL,
  )
  create(@Body() dto: CreateCreditNoteDto, @Req() req: { user: JwtUser }) {
    return this.creditNotes.create(dto, req.user);
  }

  @Post(':id/approve')
  @Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR)
  approve(
    @Param('id') id: string,
    @Body() dto: ApproveCreditNoteDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.creditNotes.approve(id, dto, req.user);
  }

  @Get()
  findAll(@Query() query: FindCreditNotesDto, @Req() req: { user: JwtUser }) {
    return this.creditNotes.findAll(req.user, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.creditNotes.findOne(id, req.user);
  }

  @Get(':id/pdf')
  async downloadPdf(
    @Param('id') id: string,
    @Req() req: { user: JwtUser },
    @Res() response: Response,
  ) {
    const note = await this.creditNotes.findOne(id, req.user);
    const buffer = await this.pdf.render(note);
    response
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${note.creditNoteNumber}.pdf"`,
        'Cache-Control': 'private, no-store',
      })
      .send(buffer);
  }
}
