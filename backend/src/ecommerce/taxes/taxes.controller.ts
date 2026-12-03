import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseEnumPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TaxesService } from './taxes.service';
import { CreateTaxDto, UpdateTaxDto } from './dto/create-taxe.dto';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { AuthenticatedOnly, Roles } from 'src/common/auth/role/role.decorator';
import { TaxKind, UserRole } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { UpdateTaxSettingDto } from './dto/tax-regime.dto';

@Controller('ecommerce/taxes')
export class TaxesController {
  constructor(private readonly taxesService: TaxesService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN)
  create(@Body() createTaxDto: CreateTaxDto) {
    return this.taxesService.create(createTaxDto);
  }

  @Get()
  @AuthenticatedOnly()
  @UseGuards(JwtAuthGuard)
  findAll() {
    return this.taxesService.findAll();
  }

  // Déclarées avant ':id', sinon « settings » serait lu comme un identifiant.
  @Get('settings')
  @AuthenticatedOnly()
  @UseGuards(JwtAuthGuard)
  findSettings(
    @Req() req: { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.taxesService.findSettings(req.user, subsidiaryId);
  }

  @Patch('settings/:kind')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN)
  updateSetting(
    @Param('kind', new ParseEnumPipe(TaxKind)) kind: TaxKind,
    @Body() dto: UpdateTaxSettingDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.taxesService.updateSetting(kind, dto, req.user);
  }

  @Get(':id')
  @AuthenticatedOnly()
  @UseGuards(JwtAuthGuard)
  findOne(@Param('id') id: string) {
    return this.taxesService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN)
  update(@Param('id') id: string, @Body() updateTaxDto: UpdateTaxDto) {
    return this.taxesService.update(id, updateTaxDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN)
  remove(@Param('id') id: string) {
    return this.taxesService.remove(id);
  }
}
