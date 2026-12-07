import {
  Body,
  Controller,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccountingAccessGuard } from 'src/accounting-access/accounting-access.guard';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { AuthenticatedOnly } from 'src/common/auth/role/role.decorator';
import { CloseFiscalYearDto } from './dto/close-fiscal-year.dto';
import { YearEndClosingService } from './year-end-closing.service';

type AuthenticatedRequest = { user: JwtUser };

@AuthenticatedOnly()
@UseGuards(JwtAuthGuard, AccountingAccessGuard)
@Controller('accounting/closing')
export class YearEndClosingController {
  constructor(private readonly closing: YearEndClosingService) {}

  @Post(':fiscalYearId/preview')
  preview(
    @Req() req: AuthenticatedRequest,
    @Param('fiscalYearId') fiscalYearId: string,
    @Body() dto: CloseFiscalYearDto,
  ) {
    return this.closing.preview(req.user, fiscalYearId, dto);
  }

  @Post(':fiscalYearId')
  close(
    @Req() req: AuthenticatedRequest,
    @Param('fiscalYearId') fiscalYearId: string,
    @Body() dto: CloseFiscalYearDto,
  ) {
    return this.closing.close(req.user, fiscalYearId, dto);
  }

  @Patch(':fiscalYearId/reopen')
  reopen(
    @Req() req: AuthenticatedRequest,
    @Param('fiscalYearId') fiscalYearId: string,
  ) {
    return this.closing.reopen(req.user, fiscalYearId);
  }
}
