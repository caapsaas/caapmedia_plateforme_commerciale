import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { ContactsService } from './contacts.service';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import {
  CurrentUser,
  Roles,
  SuperAdminReadOnly,
} from 'src/common/auth/role/role.decorator';
import type { User } from '@prisma/client';
import { UserRole } from '@prisma/client';
import { RegisterContactDto } from './dto/register-contact.dto';
import { ContactLoginDto } from './dto/contact-login.dto';
import {
  ChangeContactPasswordDto,
  ForgotContactPasswordDto,
  RejectContactProformaDto,
  ResetContactPasswordDto,
  UpdateContactProfileDto,
  VerifyContactOtpDto,
} from './dto/portal-auth.dto';
import { ContactJwtAuthGuard } from 'src/common/auth/jwt/contact-jwt.guard';
import { CustomerAuth, Public } from 'src/common/auth/role/role.decorator';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';
import { proformaFilename } from '../proformas/proforma-pdf.service';

@SuperAdminReadOnly()
@Controller('crm/contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  // --- Routes pour le portail client (publiques ou avec leur propre garde) ---

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async registerContact(@Body() registerContactDto: RegisterContactDto) {
    // Route publique pour l'auto-enregistrement d'un contact
    return this.contactsService.register(registerContactDto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async loginContact(@Body() contactLoginDto: ContactLoginDto) {
    return this.contactsService.loginContact(contactLoginDto);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logoutContact() {
    return this.contactsService.logoutContact();
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('profile')
  getContactProfile(@CurrentUser() contact: any) {
    // Note: Le guard doit être capable d'identifier un 'Contact'
    return this.contactsService.getContactProfile(contact);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Patch('profile')
  updateContactProfile(
    @CurrentUser() contact: { id: string },
    @Body() dto: UpdateContactProfileDto,
  ) {
    return this.contactsService.updateOwnProfile(contact.id, dto);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Patch('change-password')
  changeContactPassword(
    @CurrentUser() contact: { id: string },
    @Body() dto: ChangeContactPasswordDto,
  ) {
    return this.contactsService.changeOwnPassword(contact.id, dto);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  forgotContactPassword(@Body() dto: ForgotContactPasswordDto) {
    return this.contactsService.forgotPassword(dto);
  }

  @Public()
  @Post('verify-reset-otp')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  verifyContactResetOtp(@Body() dto: VerifyContactOtpDto) {
    return this.contactsService.verifyPasswordResetOtp(dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  resetContactPasswordByToken(@Body() dto: ResetContactPasswordDto) {
    return this.contactsService.resetPasswordWithToken(dto);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('orders')
  getContactOrders(
    @CurrentUser() contact: any,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    // Note: Le guard doit être capable d'identifier un 'Contact'
    return this.contactsService.getContactOrders(contact.id, paginationQuery);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('notifications')
  getContactNotifications(
    @CurrentUser() contact: { id: string },
    @Query() paginationQuery: PaginationQueryDto,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.contactsService.getContactNotifications(
      contact.id,
      unreadOnly === 'true',
      paginationQuery,
    );
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('notifications/unread-count')
  getContactUnreadCount(@CurrentUser() contact: { id: string }) {
    return this.contactsService.getContactUnreadNotificationsCount(contact.id);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Patch('notifications/read-all')
  markAllContactNotificationsAsRead(@CurrentUser() contact: { id: string }) {
    return this.contactsService.markAllContactNotificationsAsRead(contact.id);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Patch('notifications/:id/read')
  markContactNotificationAsRead(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
  ) {
    return this.contactsService.markContactNotificationAsRead(id, contact.id);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('proformas')
  getContactProformas(
    @CurrentUser() contact: { id: string },
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.contactsService.getContactProformas(
      contact.id,
      paginationQuery,
    );
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('proformas/:id/pdf')
  async downloadContactProformaPdf(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
    @Res() response: Response,
  ) {
    const { proformaNumber, buffer } =
      await this.contactsService.getContactProformaPdf(id, contact.id);
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${proformaFilename(proformaNumber)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.send(buffer);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Post('proformas/:id/accept')
  acceptContactProforma(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
  ) {
    return this.contactsService.acceptContactProforma(id, contact.id);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Post('proformas/:id/reject')
  rejectContactProforma(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
    @Body() dto: RejectContactProformaDto,
  ) {
    return this.contactsService.rejectContactProforma(
      id,
      contact.id,
      dto.reason,
    );
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('invoices/:id/pdf')
  async downloadContactInvoicePdf(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
    @Res() response: Response,
  ) {
    const { invoiceNumber, buffer } =
      await this.contactsService.getContactInvoicePdf(id, contact.id);
    const filename = `facture_${invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.send(buffer);
  }

  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  @Get('credit-notes/:id/pdf')
  async downloadContactCreditNotePdf(
    @Param('id') id: string,
    @CurrentUser() contact: { id: string },
    @Res() response: Response,
  ) {
    const { creditNoteNumber, buffer } =
      await this.contactsService.getContactCreditNotePdf(id, contact.id);
    const filename = `avoir_${creditNoteNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.send(buffer);
  }

  // --- Routes existantes pour les employés (gardées) ---

  @Post()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  create(
    @Body() createContactDto: CreateContactDto,
    @CurrentUser() user: User,
  ) {
    // Route interne pour la création de contact par un employé
    return this.contactsService.create(createContactDto, user);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  findAll(
    @CurrentUser() user: User,
    @Query() paginationQuery: PaginationQueryDto,
    @Query('subsidiaryId') filterSubsidiaryId?: string,
    @Query('salesRepId') filterSalesRepId?: string,
  ) {
    return this.contactsService.findAll(
      user,
      paginationQuery,
      filterSubsidiaryId,
      filterSalesRepId,
    );
  }

  // Recherche globale (Chantier 6) : DOIT être déclarée avant ':id' pour que
  // Nest ne capture pas "search" comme un paramètre :id.
  @Get('search')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  searchGlobal(
    @Query('q') query: string,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.contactsService.searchGlobal(query, paginationQuery);
  }

  // Coordonnées d'un client pour le suivi des créances : jamais publiques.
  @Get('summary/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findSummary(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.contactsService.findSummary(id, req.user);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  findOne(@Param('id') id: string, @CurrentUser() user: User) {
    return this.contactsService.findOne(id, user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  update(
    @Param('id') id: string,
    @Body() updateContactDto: UpdateContactDto,
    @CurrentUser() user: User,
  ) {
    return this.contactsService.update(id, updateContactDto, user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.contactsService.remove(id, user);
  }

  @Post(':id/reset-password')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  @HttpCode(HttpStatus.OK)
  resetPassword(@Param('id') id: string, @CurrentUser() user: User) {
    return this.contactsService.resetContactPassword(id, user);
  }

  @Post(':id/enable-portal')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.SECRETARY,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
    UserRole.PURCHASING_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.PRODUCTION_DIRECTOR,
  )
  @HttpCode(HttpStatus.OK)
  enablePortalAccess(@Param('id') id: string, @CurrentUser() user: User) {
    return this.contactsService.enablePortalAccess(id, user);
  }
}
