import { Module } from '@nestjs/common';
import { CostPostsController } from './cost-posts.controller';
import { CostPostsService } from './cost-posts.service';

@Module({
  controllers: [CostPostsController],
  providers: [CostPostsService],
  exports: [CostPostsService],
})
export class CostPostsModule {}
