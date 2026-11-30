import { Test, TestingModule } from '@nestjs/testing';
import { CrmtasksController } from './crmtasks.controller';
import { CrmtasksService } from './crmtasks.service';

describe('CrmtasksController', () => {
  let controller: CrmtasksController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CrmtasksController],
      providers: [{ provide: CrmtasksService, useValue: {} }],
    }).compile();

    controller = module.get<CrmtasksController>(CrmtasksController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
