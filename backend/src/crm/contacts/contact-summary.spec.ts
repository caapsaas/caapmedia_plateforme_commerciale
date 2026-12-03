import { NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import {
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from '../../common/auth/role/role.decorator';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';

const cashier = {
  id: 'u',
  role: UserRole.CAISSIER,
  activeRole: UserRole.CAISSIER,
  roles: [UserRole.CAISSIER],
  subsidiaryId: 'A',
};

describe('Customer contact summary', () => {
  it('is no longer public and is limited to receivables roles', () => {
    const reflector = new Reflector();
    // eslint-disable-next-line @typescript-eslint/unbound-method -- lu par le Reflector, sans `this`
    const handler = ContactsController.prototype.findSummary;
    expect(reflector.get(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(reflector.get<UserRole[]>(ROLES_KEY, handler)).not.toContain(
      UserRole.COMMERCIAL,
    );
  });

  it('only returns contacts of the user subsidiary or without one', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const service = Object.create(ContactsService.prototype) as ContactsService;
    Object.assign(service, { prisma: { contact: { findFirst } } });
    await expect(service.findSummary('C', cashier)).rejects.toThrow(
      NotFoundException,
    );
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'C',
          OR: [{ subsidiaryId: 'A' }, { subsidiaryId: null }],
        },
      }),
    );
  });
});
