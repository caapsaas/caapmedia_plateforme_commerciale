import { Test, TestingModule } from '@nestjs/testing';
import { AbsenceRecordService } from './absencerecord.service';
import { PrismaService } from '../../common/utils/prisma/prisma.service';

describe('AbsenceRecordService', () => {
  let service: AbsenceRecordService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AbsenceRecordService,
        {
          provide: PrismaService,
          useValue: {
            absenceRecord: {
              create: jest.fn(),
              findMany: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
              count: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<AbsenceRecordService>(AbsenceRecordService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
