import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ProductionWorkflowsService } from './production-workflows.service';
import { CreateWorkflowDto, UpdateWorkflowDto } from './dto/workflow.dto';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { Roles } from 'src/common/auth/role/role.decorator';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';
import { isSuperAdmin } from 'src/common/auth/role/role-identity';

@Controller('production/workflows')
@UseGuards(JwtAuthGuard, RoleGuard)
export class ProductionWorkflowsController {
  constructor(private readonly service: ProductionWorkflowsService) {}

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  create(@Body() dto: CreateWorkflowDto, @Req() req: { user: JwtUser }) {
    return this.service.create(dto, req.user);
  }

  // Vue consolidée : SUPER_ADMIN voit tous les workflows, Admin / Production Director voit globaux + sa filiale.
  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  findAll(
    @Query('subsidiaryId') subsidiaryId: string | undefined,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.findAll(subsidiaryId, req.user);
  }

  // Résolution du workflow d'un service (surcharge filiale prioritaire, sinon global).
  @Get('resolve/:itemId')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.PRODUCTION_DIRECTOR,
    UserRole.COMMERCIAL,
    UserRole.CAISSIER,
  )
  resolve(
    @Param('itemId') itemId: string,
    @Query('subsidiaryId') subsidiaryId: string | undefined,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.resolve(
      itemId,
      isSuperAdmin(req.user) && subsidiaryId
        ? subsidiaryId
        : req.user.subsidiaryId,
    );
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  findOne(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.service.findOne(id, req.user);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateWorkflowDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.update(id, dto, req.user);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.service.remove(id, req.user);
  }
}
