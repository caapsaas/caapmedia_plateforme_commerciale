import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ContactsService } from '../contacts/contacts.service';
import { LeadsService } from './leads.service';

describe('Public quote request', () => {
  const dto = {
    leadName: 'Visiteur',
    company: 'ABC',
    email: 'marie@example.test',
    phone: '600000000',
    description: 'Flyers',
  };

  function setup(existing: unknown) {
    const prisma = {
      lead: {
        findUnique: jest.fn().mockResolvedValue(existing),
        create: jest.fn(),
        update: jest.fn(),
      },
      quoteRequest: { create: jest.fn() },
      subsidiary: { findFirst: jest.fn().mockResolvedValue({ id: 'siege' }) },
    };
    const service = new LeadsService(
      prisma as unknown as PrismaService,
      {} as ContactsService,
    );
    return { prisma, service };
  }

  it('attaches the request without changing or exposing a known lead', async () => {
    const { prisma, service } = setup({
      id: 'lead',
      subsidiaryId: 'douala',
      convertedContactId: 'contact',
      phone: 'private',
    });
    await expect(service.createPublicLead(dto)).resolves.toEqual({
      success: true,
    });
    expect(prisma.lead.update).not.toHaveBeenCalled();
    expect(prisma.quoteRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leadId: 'lead',
        contactId: 'contact',
        subsidiaryId: 'douala',
        requesterPhone: dto.phone,
      }) as unknown,
    });
  });

  it('returns the same response for an unknown email', async () => {
    const { prisma, service } = setup(null);
    await expect(service.createPublicLead(dto)).resolves.toEqual({
      success: true,
    });
    expect(prisma.lead.create).toHaveBeenCalledTimes(1);
  });
});
