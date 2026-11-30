import { Test, TestingModule } from '@nestjs/testing';
import { MaintenanceRecordController } from './maintenance_record.controller';
import { MaintenanceRecordService } from './maintenance_record.service';

describe('MaintenanceRecordController', () => {
  let controller: MaintenanceRecordController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MaintenanceRecordController],
      providers: [{ provide: MaintenanceRecordService, useValue: {} }],
    }).compile();

    controller = module.get<MaintenanceRecordController>(
      MaintenanceRecordController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
