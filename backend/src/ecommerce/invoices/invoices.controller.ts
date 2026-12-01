import {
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
import { FindInvoicesDto } from './dto/find-invoices.dto';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoicesService } from './invoices.service';

// Défaut de la classe = lecture ; seule l'émission est plus restreinte.
@SuperAdminReadOnly()
@Controller('ecommerce/invoices')
@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(
  UserRole.ADMIN,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.CAISSIER,
  UserRole.COMMERCIAL,
)
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly pdf: InvoicePdfService,
  ) {}

  @Post('from-order/:orderId')
  @Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.CAISSIER)
  issue(@Param('orderId') orderId: string, @Req() req: { user: JwtUser }) {
    return this.invoices.issueFromOrder(orderId, req.user);
  }

  @Get()
  findAll(@Query() query: FindInvoicesDto, @Req() req: { user: JwtUser }) {
    return this.invoices.findAll(req.user, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.invoices.findOne(id, req.user);
  }

  @Get(':id/pdf')
  async downloadPdf(
    @Param('id') id: string,
    @Req() req: { user: JwtUser },
    @Res() response: Response,
  ) {
    const invoice = await this.invoices.findOne(id, req.user);
    const buffer = await this.pdf.render(invoice);
    response
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoice.invoiceNumber}.pdf"`,
        'Cache-Control': 'private, no-store',
      })
      .send(buffer);
  }
}
