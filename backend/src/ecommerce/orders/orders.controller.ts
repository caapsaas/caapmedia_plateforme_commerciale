import type { Response } from 'express';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { OrderDesignUploadInterceptor } from './order-design-upload.interceptor';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { ContactJwtAuthGuard } from 'src/common/auth/jwt/contact-jwt.guard';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import {
  CustomerAuth,
  Roles,
  SuperAdminReadOnly,
} from 'src/common/auth/role/role.decorator';
import {
  CreateOrderBySalesRepDto,
  RecordPaymentDto,
  SettleReceivablesDto,
  UpdateOrderStatusDto,
  updateProductionStatusDto,
} from './dto/create-order.dto';
import { FindAllOrdersDto } from './dto/find-all-orders.dto';
import { SetMetadata } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';

@SuperAdminReadOnly()
@Controller('ecommerce/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  /**
   * Création d'une commande interne avec fichiers.
   * Exemple d'URL : /ecommerce/orders/by-salesrep
   */
  @Post('by-salesrep')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.CAISSIER)
  @UseInterceptors(OrderDesignUploadInterceptor)
  createBySalesRep(
    @Body() createOrderDto: CreateOrderBySalesRepDto,
    @UploadedFiles() files: { designFiles?: Express.Multer.File[] },
    @Req() req,
  ) {
    return this.ordersService.createBySalesRep(
      createOrderDto,
      req.user,
      files?.designFiles,
    );
  }

  /**
   * Création d'une commande interne en JSON, sans fichiers.
   * Exemple d'URL : /ecommerce/orders/by-salesrep/json
   */
  @Post('by-salesrep/json')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.CAISSIER)
  createBySalesRepJson(
    @Body() createOrderDto: CreateOrderBySalesRepDto,
    @Req() req,
  ) {
    return this.ordersService.createBySalesRep(createOrderDto, req.user, []);
  }

  /**
   * Endpoint pour récupérer toutes les commandes d'une filiale
   * Exemple d'URL : /ecommerce/orders
   */
  @Get()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findAll(@Query() query: FindAllOrdersDto, @Req() req) {
    return this.ordersService.findAll(req.user, query);
  }

  // Les créances clients se consultent via GET /ecommerce/orders filtré par
  // paymentStatus (voir CreditManagement.tsx) — les anciennes routes
  // /credit et /credit/:id (compte crédit jamais alimenté) ont été retirées.

  /**
   * Commandes en attente de validation par le directeur de production.
   * Doit être déclaré AVANT `:id`.
   * Exemple d'URL : GET /ecommerce/orders/pending-validation
   */
  @Get('pending-validation')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR, UserRole.SUPER_ADMIN)
  findPendingValidation(
    @Req() req,
    @Query() paginationQuery: PaginationQueryDto,
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.ordersService.findPendingValidation(
      req.user,
      subsidiaryId,
      paginationQuery,
    );
  }

  /**
   * Valide une commande pour qu'elle entre en production.
   * Doit être déclaré AVANT `:id`.
   * Exemple d'URL : PATCH /ecommerce/orders/validate-production/:id
   */
  @Patch('validate-production/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  validateForProduction(@Param('id') id: string, @Req() req) {
    return this.ordersService.validateForProduction(id, req.user);
  }

  /**
   * Rejette une commande (retour au commercial).
   * Doit être déclaré AVANT `:id`.
   * Exemple d'URL : PATCH /ecommerce/orders/reject-order/:id
   */
  @Patch('reject-order/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  rejectOrder(
    @Param('id') id: string,
    @Body('cancellationReason') cancellationReason: string,
    @Req() req: { user: JwtUser },
  ) {
    return this.ordersService.rejectByProductionDirector(
      id,
      cancellationReason,
      req.user,
    );
  }

  /**
   * Endpoint pour récupérer les meilleures ventes
   * Doit être déclaré AVANT `:id` sinon NestJS route `analytics/top-selling` vers `findOne`.
   * Exemple d'URL : /ecommerce/orders/analytics/top-selling
   */
  @Get('analytics/top-selling')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findTopSellingProducts(@Query() query: FindAllOrdersDto, @Req() req) {
    return this.ordersService.getBestSellingProducts(req.user, query);
  }

  /**
   * Endpoint pour récupérer une commande par son ID
   * Exemple d'URL : /ecommerce/orders/:id
   */
  @Get('payment-accounts')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.CAISSIER)
  findPaymentAccounts(@Req() req: { user: JwtUser }) {
    return this.ordersService.findPaymentAccounts(req.user);
  }

  @Get('cashier/daily-receipts')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.CAISSIER)
  getCashierDailyReceipts(
    @Req() req: { user: JwtUser },
    @Query('date') date?: string,
  ) {
    return this.ordersService.getCashierDailyReceipts(req.user, date);
  }

  @Get('staff/:id/receipts')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findOrderReceipts(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.ordersService.getOrderReceipts(id, req.user);
  }

  @Get('receipts/:transactionId/pdf')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  async downloadOrderReceiptPdf(
    @Param('transactionId') transactionId: string,
    @Req() req: { user: JwtUser },
    @Res() res: Response,
  ) {
    const { receiptNumber, buffer } =
      await this.ordersService.getOrderReceiptPdf(transactionId, req.user);
    const filename = `${receiptNumber.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(buffer);
  }

  @Get('staff/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.FINANCIAL_DIRECTOR,
    UserRole.CAISSIER,
  )
  findStaffOrder(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.ordersService.findOne(id, req.user);
  }

  @Get(':id')
  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  findOne(@Param('id') id: string, @Req() req) {
    return this.ordersService.findOneForCustomer(id, req.user);
  }

  /**
   * Endpoint pour récupérer les commandes par client
   * Exemple d'URL : /ecommerce/orders/customer/:customerId
   */
  @Get('customer/:customerId')
  @CustomerAuth()
  @UseGuards(ContactJwtAuthGuard)
  findByCustomer(@Param('customerId') customerId: string, @Req() req) {
    return this.ordersService.findGroupsByCustomer(customerId, req.user);
  }

  /**
   * Endpoint pour mettre à jour le statut d'une commande
   * Exemple d'URL : /ecommerce/orders/:id/order-status
   */
  @Patch('/order-status/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(
    UserRole.ADMIN,
    UserRole.COMMERCIAL,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.CAISSIER,
  )
  updateOrderStatus(
    @Param('id') id: string,
    @Body() updateOrderStatusDto: UpdateOrderStatusDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.ordersService.updateOrderStatus(
      id,
      updateOrderStatusDto,
      req.user,
    );
  }

  /**
   * Endpoint pour mettre à jour le statut de production d'une commande
   * Exemple d'URL : /ecommerce/orders/:id/production-status
   */
  @Patch('/production-status/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  updateProductionStatus(
    @Param('id') id: string,
    @Body() updateProductionStatusDto: updateProductionStatusDto,
    @Req() req,
  ) {
    return this.ordersService.updateProductionStatus(
      id,
      updateProductionStatusDto,
      req.user,
    );
  }

  @Post('settle-receivables')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.CAISSIER)
  settleReceivables(
    @Body() settleReceivablesDto: SettleReceivablesDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.ordersService.settleReceivables(settleReceivablesDto, req.user);
  }

  /**
   * Endpoint pour enregistrer un paiement pour une commande
   * Exemple d'URL : PATCH /ecommerce/orders/payment/:id
   */
  @Patch('/payment/:id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.CAISSIER)
  recordPayment(
    @Param('id') id: string,
    @Body() recordPaymentDto: RecordPaymentDto,
    @Req() req,
  ) {
    return this.ordersService.recordPayment(id, recordPaymentDto, req.user);
  }
}
