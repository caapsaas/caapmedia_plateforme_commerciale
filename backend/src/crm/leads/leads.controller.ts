// src/crm/leads/leads.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFiles,
  ParseUUIDPipe,
} from '@nestjs/common';
import { LeadsService } from './leads.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import {
  PublicQuoteRequestDto,
  UpdateQuoteRequestStatusDto,
} from './dto/public-quote-request.dto';
import { PublicQuoteUploadInterceptor } from './quote-upload.interceptor';
import { UpdateLeadDto } from './dto/update-lead.dto';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import {
  CurrentUser,
  Public,
  Roles,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { type User, UserRole } from '@prisma/client';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';

@SuperAdminReadOnly()
@Controller('crm/leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Public()
  @Post('quote-request')
  @UseInterceptors(PublicQuoteUploadInterceptor)
  createPublicQuoteRequest(
    @Body() publicQuoteRequestDto: PublicQuoteRequestDto,
    @UploadedFiles()
    files?: { designFiles?: Express.Multer.File[] },
  ) {
    return this.leadsService.createPublicLead(
      publicQuoteRequestDto,
      files?.designFiles,
    );
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Get('quote-requests')
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  findQuoteRequests(
    @CurrentUser() user: User,
    @Query() paginationQuery: PaginationQueryDto,
    @Query('status') status?: string,
  ) {
    return this.leadsService.findQuoteRequests(user, paginationQuery, status);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Patch('quote-requests/:id/status')
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL)
  updateQuoteRequestStatus(
    @Param('id') id: string,
    @Body() dto: UpdateQuoteRequestStatusDto,
    @CurrentUser() user: User,
  ) {
    return this.leadsService.updateQuoteRequestStatus(id, dto.status, user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Post()
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  create(@Body() createLeadDto: CreateLeadDto, @CurrentUser() user: User) {
    return this.leadsService.create(createLeadDto, user);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  findAll(
    @CurrentUser() user: User,
    @Query() paginationQuery: PaginationQueryDto,
    @Query('subsidiaryId') filterSubsidiaryId?: string,
    @Query('salesRepId') filterSalesRepId?: string,
  ) {
    return this.leadsService.findAll(
      user,
      paginationQuery,
      filterSubsidiaryId,
      filterSalesRepId,
    );
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Get(':id')
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.leadsService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Patch(':id')
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateLeadDto: UpdateLeadDto,
    @CurrentUser() user: User,
  ) {
    return this.leadsService.update(id, updateLeadDto);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Delete(':id')
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.leadsService.remove(id);
  }

  @UseGuards(JwtAuthGuard, RoleGuard)
  @Post(':id/convert')
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
  )
  convert(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.leadsService.convert(id, user);
  }
}
