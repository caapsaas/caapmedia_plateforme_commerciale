import { Body, Controller, Get, GoneException, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../common/auth/role/role.decorator';
import { SecurePointageDto } from '../dto/secure-pointage.dto';
import { AttendanceSecurityService } from '../services/attendance-security.service';

@Public()
@Controller('pointage')
export class PointageController {
  constructor(private readonly security: AttendanceSecurityService) {}
  @Get('employees')
  employees() {
    throw new GoneException('La liste publique des employés est désactivée.');
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  pointage(@Body() dto: SecurePointageDto, @Req() req: Request) {
    const secChUaMobile = req.headers['sec-ch-ua-mobile'];
    return this.security.pointage(dto, {
      userAgent:
        typeof req.headers['user-agent'] === 'string'
          ? req.headers['user-agent']
          : undefined,
      secChUaMobile:
        typeof secChUaMobile === 'string' ? secChUaMobile : undefined,
    });
  }
}
