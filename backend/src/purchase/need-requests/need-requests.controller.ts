import {
  RoleGuard,
} from '../../common/auth/role/role.guard';
import {
  SUPER_ADMIN_READ_ONLY_KEY,
  SuperAdminReadOnly,
} from '../../common/auth/role/role.decorator';
import { PayNeedRequestDto } from './dto/pay-need-request.dto';
import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt/jwt.guard';
import { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import {
  ConvertNeedToExpenseDto,
  ConvertNeedToPurchaseOrderDto,
  CreateNeedRequestDto,
  ReviewNeedRequestDto,
} from './dto/need-request.dto';
import { NeedRequestsService } from './need-requests.service';

@SuperAdminReadOnly()
@Controller('purchasing/need-requests')
@UseGuards(JwtAuthGuard, RoleGuard)
export class NeedRequestsController {
  constructor(private readonly service: NeedRequestsService) {}
  @Get()
  list(@Req() req: Request & { user: JwtUser }) {
    return this.service.findAll(req.user);
  }
  @Post()
  create(
    @Req() req: Request & { user: JwtUser },
    @Body() dto: CreateNeedRequestDto,
  ) {
    return this.service.create(req.user, dto);
  }
  @Get('payable')
  findPayable(
    @Req() req: Request & { user: JwtUser },
    @Query('subsidiaryId') subsidiaryId?: string,
  ) {
    return this.service.findPayable(req.user, subsidiaryId);
  }
  @Get(':id/payment-account')
  paymentAccount(
    @Req() req: Request & { user: JwtUser },
    @Param('id') id: string,
  ) {
    return this.service.paymentAccount(req.user, id);
  }
  @Post(':id/pay')
  pay(
    @Req() req: Request & { user: JwtUser },
    @Param('id') id: string,
    @Body() dto: PayNeedRequestDto,
  ) {
    return this.service.pay(req.user, id, dto);
  }
  @Post(':id/convert-expense')
  convertToExpense(
    @Req() req: Request & { user: JwtUser },
    @Param('id') id: string,
    @Body() dto: ConvertNeedToExpenseDto,
  ) {
    return this.service.convertToExpense(req.user, id, dto);
  }
  @Post(':id/convert-purchase-order')
  convertToPurchaseOrder(
    @Req() req: Request & { user: JwtUser },
    @Param('id') id: string,
    @Body() dto: ConvertNeedToPurchaseOrderDto,
  ) {
    return this.service.convertToPurchaseOrder(req.user, id, dto);
  }
  @SetMetadata(SUPER_ADMIN_READ_ONLY_KEY, false)
  @Patch(':id/review')
  review(
    @Req() req: Request & { user: JwtUser },
    @Param('id') id: string,
    @Body() dto: ReviewNeedRequestDto,
  ) {
    return this.service.review(req.user, id, dto);
  }
}
