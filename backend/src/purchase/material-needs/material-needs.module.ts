import { Module } from '@nestjs/common';
import { MaterialNeedsController } from './material-needs.controller';
import { MaterialNeedsService } from './material-needs.service';

@Module({
  controllers: [MaterialNeedsController],
  providers: [MaterialNeedsService],
  exports: [MaterialNeedsService],
})
export class MaterialNeedsModule {}
