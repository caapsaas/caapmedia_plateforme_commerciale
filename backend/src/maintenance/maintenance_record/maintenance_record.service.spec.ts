import { Test, TestingModule } from '@nestjs/testing';
import { MaintenanceRecordService } from './maintenance_record.service';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';

describe('MaintenanceRecordService', () => {
  let service: MaintenanceRecordService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MaintenanceRecordService,
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();

    service = module.get<MaintenanceRecordService>(MaintenanceRecordService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
