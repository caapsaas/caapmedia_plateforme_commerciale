import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseBoolPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { CurrentUser, Roles } from 'src/common/auth/role/role.decorator';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { CostPostsService } from './cost-posts.service';
import {
  CreateCostPostDto,
  ReorderCostPostsDto,
  SetCostPostRateDto,
  UpdateCostPostDto,
} from './dto/cost-post.dto';

const MANAGERS = [UserRole.SUPER_ADMIN, UserRole.ADMIN] as const;

// Le catalogue est commun au groupe ; le tarif lu et écrit est toujours celui
// de la filiale active de l'utilisateur (jamais un id passé par le client).
@Controller('production/cost-posts')
@UseGuards(JwtAuthGuard, RoleGuard)
export class CostPostsController {
  constructor(private readonly service: CostPostsService) {}

  @Get()
  @Roles(...MANAGERS, UserRole.COMMERCIAL, UserRole.FINANCIAL_DIRECTOR)
  findAll(
    @CurrentUser() user: JwtUser,
    @Query('includeInactive', new ParseBoolPipe({ optional: true }))
    includeInactive?: boolean,
  ) {
    return this.service.findAll(user.subsidiaryId, includeInactive ?? false);
  }

  @Post()
  @Roles(...MANAGERS)
  create(@Body() dto: CreateCostPostDto) {
    return this.service.create(dto);
  }

  @Put('order')
  @Roles(...MANAGERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@Body() dto: ReorderCostPostsDto) {
    return this.service.reorder(dto.ids);
  }

  @Patch(':id')
  @Roles(...MANAGERS)
  update(@Param('id') id: string, @Body() dto: UpdateCostPostDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles(...MANAGERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }

  @Put(':id/rate')
  @Roles(...MANAGERS)
  setRate(
    @Param('id') id: string,
    @Body() dto: SetCostPostRateDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.service.setRate(id, user.subsidiaryId, dto);
  }
}
