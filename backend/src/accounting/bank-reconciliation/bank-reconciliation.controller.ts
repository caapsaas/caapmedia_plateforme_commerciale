import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccountingAccessGuard } from 'src/accounting-access/accounting-access.guard';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { AuthenticatedOnly } from 'src/common/auth/role/role.decorator';
import { BankReconciliationService } from './bank-reconciliation.service';
import {
  AddStatementLinesDto,
  CreateBankReconciliationDto,
  MatchStatementLineDto,
} from './dto/bank-reconciliation.dto';

type AuthenticatedRequest = { user: JwtUser };

@AuthenticatedOnly()
@UseGuards(JwtAuthGuard, AccountingAccessGuard)
@Controller('accounting/bank-reconciliations')
export class BankReconciliationController {
  constructor(private readonly service: BankReconciliationService) {}

  @Get()
  list(
    @Req() req: AuthenticatedRequest,
    @Query('treasuryAccountId') treasuryAccountId?: string,
  ) {
    return this.service.list(req.user, treasuryAccountId);
  }

  @Post()
  create(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateBankReconciliationDto,
  ) {
    return this.service.create(req.user, dto);
  }

  @Get(':id')
  getWorkspace(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.getWorkspace(req.user, id);
  }

  @Post(':id/statement-lines')
  addStatementLines(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: AddStatementLinesDto,
  ) {
    return this.service.addStatementLines(req.user, id, dto);
  }

  @Delete(':id/statement-lines/:lineId')
  removeStatementLine(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
  ) {
    return this.service.removeStatementLine(req.user, id, lineId);
  }

  @Post(':id/match')
  match(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: MatchStatementLineDto,
  ) {
    return this.service.match(req.user, id, dto);
  }

  @Delete(':id/match/:statementLineId')
  unmatch(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('statementLineId') statementLineId: string,
  ) {
    return this.service.unmatch(req.user, id, statementLineId);
  }

  @Post(':id/complete')
  complete(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.service.complete(req.user, id);
  }
}
