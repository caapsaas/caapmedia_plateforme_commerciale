import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { RoleCockpitService } from './role-cockpit.service';

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, RoleCockpitService],
  exports: [AnalyticsService, RoleCockpitService],
})
export class AnalyticsModule {}
