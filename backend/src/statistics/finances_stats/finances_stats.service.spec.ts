import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { FinancesStatsService } from './finances_stats.service';

describe('FinancesStatsService', () => {
  let service: FinancesStatsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FinancesStatsService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();

    service = module.get<FinancesStatsService>(FinancesStatsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
