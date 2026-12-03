import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AccountingAccessGuard } from 'src/accounting-access/accounting-access.guard';
import { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { AuthenticatedOnly } from 'src/common/auth/role/role.decorator';
import {
  AgedBalanceQueryDto,
  LetterLinesDto,
  OpenItemsQueryDto,
  UnletterDto,
} from './dto/lettrage.dto';
import { LettrageService } from './lettrage.service';

type AuthenticatedRequest = { user: JwtUser };

@AuthenticatedOnly()
@UseGuards(JwtAuthGuard, AccountingAccessGuard)
@Controller('accounting/lettrage')
export class LettrageController {
  constructor(private readonly lettrageService: LettrageService) {}

  @Get('open-items')
  getOpenItems(
    @Req() req: AuthenticatedRequest,
    @Query() query: OpenItemsQueryDto,
  ) {
    return this.lettrageService.getOpenItems(req.user, query);
  }

  @Get('aged-balance')
  getAgedBalance(
    @Req() req: AuthenticatedRequest,
    @Query() query: AgedBalanceQueryDto,
  ) {
    return this.lettrageService.getAgedBalance(req.user, query);
  }

  @Post()
  letter(@Req() req: AuthenticatedRequest, @Body() dto: LetterLinesDto) {
    return this.lettrageService.letter(req.user, dto);
  }

  @Post('unletter')
  unletter(@Req() req: AuthenticatedRequest, @Body() dto: UnletterDto) {
    return this.lettrageService.unletter(req.user, dto);
  }
}
