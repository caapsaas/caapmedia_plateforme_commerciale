import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { IncomestatementService } from './incomestatement.service';

describe('IncomestatementService', () => {
  let service: IncomestatementService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IncomestatementService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();

    service = module.get<IncomestatementService>(IncomestatementService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
