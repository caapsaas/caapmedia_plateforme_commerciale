import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { CrmtasksService } from './crmtasks.service';

describe('CrmtasksService', () => {
  let service: CrmtasksService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CrmtasksService, { provide: PrismaService, useValue: {} }],
    }).compile();

    service = module.get<CrmtasksService>(CrmtasksService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
