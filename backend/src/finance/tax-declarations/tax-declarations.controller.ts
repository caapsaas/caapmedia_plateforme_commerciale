import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { CurrentUser, Roles } from 'src/common/auth/role/role.decorator';
import {
  DeclarationPeriodDto,
  ListDeclarationsQueryDto,
  PayDeclarationDto,
  TeledeclareDto,
} from './dto/tax-declaration.dto';
import { TaxDeclarationsService } from './tax-declarations.service';

@UseGuards(JwtAuthGuard, RoleGuard)
@Roles(UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.SUPER_ADMIN)
@Controller('finance/tax-declarations')
export class TaxDeclarationsController {
  constructor(private readonly declarations: TaxDeclarationsService) {}

  @Get()
  list(@CurrentUser() user: JwtUser, @Query() query: ListDeclarationsQueryDto) {
    return this.declarations.list(user, query);
  }

  @Post('compute')
  compute(@CurrentUser() user: JwtUser, @Body() dto: DeclarationPeriodDto) {
    return this.declarations.compute(user, dto);
  }

  @Patch(':id/teledeclare')
  teledeclare(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: TeledeclareDto,
  ) {
    return this.declarations.teledeclare(user, id, dto);
  }

  // Approbation et décaissement : direction financière uniquement.
  @Roles(UserRole.FINANCIAL_DIRECTOR, UserRole.SUPER_ADMIN)
  @Patch(':id/approve')
  approve(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.declarations.approve(user, id);
  }

  @Roles(UserRole.FINANCIAL_DIRECTOR, UserRole.SUPER_ADMIN)
  @Post(':id/pay')
  pay(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: PayDeclarationDto,
  ) {
    return this.declarations.pay(user, id, dto);
  }
}
