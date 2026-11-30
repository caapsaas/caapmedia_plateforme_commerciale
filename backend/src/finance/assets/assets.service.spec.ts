import { Test, TestingModule } from '@nestjs/testing';
import { AccountingOutboxService } from '../../accounting/outbox/accounting-outbox.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { TreasuryService } from '../treasury/treasury.service';
import { AssetsService } from './assets.service';

describe('AssetsService', () => {
  let service: AssetsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AssetsService,
        { provide: PrismaService, useValue: {} },
        { provide: TreasuryService, useValue: {} },
        { provide: AccountingOutboxService, useValue: {} },
      ],
    }).compile();

    service = module.get<AssetsService>(AssetsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
