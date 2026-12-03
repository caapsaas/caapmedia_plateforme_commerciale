import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { DebtsService } from './debts.service';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import { RoleGuard } from '../../common/auth/role/role.guard';
import { CurrentUser, Roles } from '../../common/auth/role/role.decorator';
import { PaginationQueryDto } from 'src/common/pagination/dto/pagination-query.dto';

import { PaySupplierDebtDto } from './dto/pay-supplier-debt.dto';
import { CreateLongTermDebtDto } from './dto/create-long-term-debt.dto';
import { UpdateLongTermDebtDto } from './dto/update-long-term-debt.dto';
import { CreateSupplierCreditNoteDto } from './dto/create-supplier-credit-note.dto';

@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(
  UserRole.ADMIN,
  UserRole.FINANCIAL_DIRECTOR,
  UserRole.SUPER_ADMIN,
  UserRole.PURCHASING_MANAGER,
)
@Controller('finance/debts')
export class DebtsController {
  constructor(private readonly debtsService: DebtsService) {}

  // --- Supplier Debts Routes ---
  // Pas de route de création manuelle : une dette fournisseur résulte
  // toujours d'un bon de commande (voir PurchaseOrdersService.create).
  @Get('supplier')
  findAllSupplierDebts(
    @CurrentUser() user: JwtUser,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.debtsService.findAllSupplierDebts(user, paginationQuery);
  }

  @Post('supplier/:id/pay')
  paySupplierDebt(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() payDto: PaySupplierDebtDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.debtsService.paySupplierDebt(id, payDto, user);
  }

  @Get('supplier-credit-notes')
  findAllSupplierCreditNotes(
    @CurrentUser() user: JwtUser,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.debtsService.findAllSupplierCreditNotes(user, paginationQuery);
  }

  @Post('supplier-credit-notes')
  createSupplierCreditNote(
    @Body() createDto: CreateSupplierCreditNoteDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.debtsService.createSupplierCreditNote(createDto, user);
  }

  @Post('supplier-credit-notes/:id/apply')
  applySupplierCreditNote(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.debtsService.applySupplierCreditNote(id, user);
  }

  // --- Long-Term Debts Routes ---
  @Post('long-term')
  createLongTermDebt(
    @Body() createDto: CreateLongTermDebtDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.debtsService.createLongTermDebt(createDto, user);
  }

  @Get('long-term')
  findAllLongTermDebts(
    @CurrentUser() user: JwtUser,
    @Query() paginationQuery: PaginationQueryDto,
  ) {
    return this.debtsService.findAllLongTermDebts(user, paginationQuery);
  }

  @Patch('long-term/:id')
  updateLongTermDebt(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateLongTermDebtDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.debtsService.updateLongTermDebt(id, updateDto, user);
  }
}
