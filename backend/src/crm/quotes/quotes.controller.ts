import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  CurrentUser,
  Roles,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { QuoteInputDto, QuoteListQueryDto } from './dto/quote.dto';
import { quoteToCsv } from './quote-csv';
import { QuotePdfService, quoteFilename } from './quote-pdf.service';
import { QuotesService } from './quotes.service';

// Coûts et marges : rôles commerciaux et finance uniquement (pas le secrétariat).
@SuperAdminReadOnly()
@Controller('crm/quotes')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.FINANCIAL_DIRECTOR)
export class QuotesController {
  constructor(
    private readonly quotes: QuotesService,
    private readonly pdf: QuotePdfService,
  ) {}

  @Get()
  findAll(@CurrentUser() user: JwtUser, @Query() query: QuoteListQueryDto) {
    return this.quotes.findAll(user, query);
  }

  @Post('preview')
  preview(@Body() dto: QuoteInputDto, @CurrentUser() user: JwtUser) {
    return this.quotes.preview(dto, user);
  }

  @Get(':id/pdf')
  async exportPdf(
    @Param('id') id: string,
    @CurrentUser() user: JwtUser,
    @Res() res: Response,
  ) {
    const quote = await this.quotes.findForDocument(id, user);
    const buffer = await this.pdf.render(quote);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${quoteFilename(quote, 'pdf')}"`,
    });
    res.send(buffer);
  }

  @Get(':id/csv')
  async exportCsv(
    @Param('id') id: string,
    @CurrentUser() user: JwtUser,
    @Res() res: Response,
  ) {
    const quote = await this.quotes.findForDocument(id, user);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${quoteFilename(quote, 'csv')}"`,
    });
    res.send(quoteToCsv(quote));
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.quotes.findOne(id, user);
  }

  @Post()
  create(@Body() dto: QuoteInputDto, @CurrentUser() user: JwtUser) {
    return this.quotes.create(dto, user);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: QuoteInputDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.quotes.update(id, dto, user);
  }

  @Post(':id/validate')
  validate(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.quotes.validate(id, user);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.quotes.cancel(id, user);
  }

  @Post(':id/copy')
  copy(@Param('id') id: string, @CurrentUser() user: JwtUser) {
    return this.quotes.copy(id, user);
  }
}
