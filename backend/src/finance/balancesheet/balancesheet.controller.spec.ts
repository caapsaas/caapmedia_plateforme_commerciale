import { Test, TestingModule } from '@nestjs/testing';
import { BalancesheetController } from './balancesheet.controller';
import { BalancesheetService } from './balancesheet.service';

describe('BalancesheetController', () => {
  let controller: BalancesheetController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BalancesheetController],
      providers: [
        {
          provide: BalancesheetService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<BalancesheetController>(BalancesheetController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
