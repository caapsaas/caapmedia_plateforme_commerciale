import { Test, TestingModule } from '@nestjs/testing';
import { AccountingBalanceService } from '../../accounting/shared/accounting-balance.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { BalancesheetService } from './balancesheet.service';

describe('BalancesheetService', () => {
  let service: BalancesheetService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BalancesheetService,
        { provide: PrismaService, useValue: {} },
        { provide: AccountingBalanceService, useValue: {} },
      ],
    }).compile();

    service = module.get<BalancesheetService>(BalancesheetService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
