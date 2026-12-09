import { MaterialNeedsModule } from '../material-needs/material-needs.module';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StockMovementsController } from './stock-movements.controller';
import { StockMovementsService } from './stock-movements.service';
import { StockTransfersController } from './stock-transfers.controller';
import { StockTransfersService } from './stock-transfers.service';

@Module({
  imports: [MaterialNeedsModule, NotificationsModule],
  controllers: [StockMovementsController, StockTransfersController],
  providers: [StockMovementsService, StockTransfersService],
  exports: [StockMovementsService, StockTransfersService],
})
export class StockMovementsModule {}
