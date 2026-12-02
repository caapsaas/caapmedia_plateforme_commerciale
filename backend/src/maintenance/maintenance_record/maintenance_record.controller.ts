import {
  Controller,
  Post,
  Body,
  Patch,
  Delete,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { MaintenanceRecordService } from 'src/maintenance/maintenance_record/maintenance_record.service';
import {
  CreateMaintenanceRecordDto,
  UpdateMaintenanceRecordDto,
  SearchMaintenanceRecordDto,
  FindMaintenanceRecordsDto,
  LinkMaintenanceFinanceDto,
} from 'src/maintenance/maintenance_record/dto/create-maintenance_record.dto';
import { JwtAuthGuard } from 'src/common/auth/jwt/jwt.guard';
import { RoleGuard } from 'src/common/auth/role/role.guard';
import { Roles, SuperAdminReadOnly } from 'src/common/auth/role/role.decorator';
import { UserRole } from '@prisma/client';
import type { JwtUser } from 'src/common/auth/jwt/jwt-user.interface';

@Controller('maintenance-records')
@SuperAdminReadOnly()
export class MaintenanceRecordController {
  constructor(private service: MaintenanceRecordService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  create(
    @Body() createMaintenanceRecordDto: CreateMaintenanceRecordDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.create(createMaintenanceRecordDto, req.user);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  findAll(
    @Query() query: FindMaintenanceRecordsDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.findAll(query, req.user);
  }

  @Get('search')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  search(
    @Query() dto: SearchMaintenanceRecordDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.search(dto, req.user);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  findOne(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.service.findOne(id, req.user);
  }

  @Post(':id/link-finance')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  linkFinance(
    @Param('id') id: string,
    @Body() dto: LinkMaintenanceFinanceDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.linkFinance(id, dto, req.user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  update(
    @Param('id') id: string,
    @Body() updateMaintenanceRecordDto: UpdateMaintenanceRecordDto,
    @Req() req: { user: JwtUser },
  ) {
    return this.service.update(id, updateMaintenanceRecordDto, req.user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR)
  remove(@Param('id') id: string, @Req() req: { user: JwtUser }) {
    return this.service.remove(id, req.user);
  }
}
