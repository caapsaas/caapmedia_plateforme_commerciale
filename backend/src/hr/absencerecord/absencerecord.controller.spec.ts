import { Test, TestingModule } from '@nestjs/testing';
import { AbsencerecordController } from './absencerecord.controller';
import { AbsenceRecordService } from './absencerecord.service';

describe('AbsencerecordController', () => {
  let controller: AbsencerecordController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AbsencerecordController],
      providers: [
        {
          provide: AbsenceRecordService,
          useValue: {
            create: jest.fn(),
            generateDailyAbsences: jest.fn(),
            getSubsidiaryCalendar: jest.fn(),
            updateWorkingDays: jest.fn(),
            addHoliday: jest.fn(),
            removeHoliday: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<AbsencerecordController>(AbsencerecordController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
