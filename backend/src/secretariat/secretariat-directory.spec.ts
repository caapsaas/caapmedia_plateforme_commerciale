import { UserRole } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import { EmployeeController } from '../hr/employee/employee.controller';
import { ROLES_KEY } from '../common/auth/role/role.decorator';
import { EmailService } from '../common/utils/email/email.service';
import { LoggerService } from '../common/utils/logger/logger.service';
import { PrismaService } from '../common/utils/prisma/prisma.service';
import { SecretariatService } from './secretariat.service';

describe('Staff directory for the secretariat', () => {
  it('returns only names and positions of current staff in the subsidiary', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new SecretariatService(
      { employee: { findMany } } as unknown as PrismaService,
      {} as LoggerService,
      {} as EmailService,
    );
    await service.getStaffDirectory({
      subsidiaryId: 'A',
      hasGlobalScope: false,
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ subsidiaryId: 'A' }) as unknown,
        select: { id: true, firstName: true, lastName: true, positions: true },
      }),
    );
  });

  it('keeps full HR records away from secretaries', () => {
    const reflector = new Reflector();
    for (const handler of [
      // eslint-disable-next-line @typescript-eslint/unbound-method -- méthodes lues par le Reflector, sans `this`
      EmployeeController.prototype.findAll,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- méthodes lues par le Reflector, sans `this`
      EmployeeController.prototype.findOne,
    ]) {
      expect(reflector.get<UserRole[]>(ROLES_KEY, handler)).not.toContain(
        UserRole.SECRETARY,
      );
    }
  });
});
