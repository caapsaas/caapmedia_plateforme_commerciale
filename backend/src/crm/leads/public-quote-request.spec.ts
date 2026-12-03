import { ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { ContactsService } from '../contacts/contacts.service';
import { LeadsService } from './leads.service';
import { PublicQuoteRequestDto } from './dto/public-quote-request.dto';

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

  it('stores cart items, uploaded design file paths, and notifies branch commercials', async () => {
    const notifyUsersByRole = jest.fn().mockResolvedValue([]);
    const prisma = {
      lead: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'lead-1' }),
      },
      item: {
        findMany: jest.fn().mockResolvedValue([{ id: 'prod-1' }]),
      },
      quoteRequest: { create: jest.fn() },
      subsidiary: { findFirst: jest.fn().mockResolvedValue({ id: 'siege' }) },
    };
    const service = new LeadsService(
      prisma as never,
      {} as ContactsService,
      { notifyUsersByRole } as never,
    );

    const file = {
      originalname: 'flyer-maquette.pdf',
      filename: 'public-quotes/uuid.pdf',
    } as Express.Multer.File;

    await expect(
      service.createPublicLead(
        {
          ...dto,
          items: [
            {
              productId: 'prod-1',
              quantity: 500,
              specValues: { format: 'A5' },
              designFileIndex: 0,
            },
          ],
        },
        [file],
      ),
    ).resolves.toEqual({ success: true });

    expect(prisma.lead.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        quoteRequests: {
          create: expect.objectContaining({
            items: {
              create: [
                expect.objectContaining({
                  productId: 'prod-1',
                  quantity: 500,
                  specValues: { format: 'A5' },
                  designFileName: 'flyer-maquette.pdf',
                  designFileUrl:
                    '/public/order_item_img/public-quotes/uuid.pdf',
                }),
              ],
            },
          }),
        },
      }),
    });
    expect(notifyUsersByRole).toHaveBeenCalledWith(
      'siege',
      'COMMERCIAL',
      expect.objectContaining({
        type: 'QUOTE_REQUEST_RECEIVED',
      }),
    );
  });

  it('preserves productId and item fields when items is JSON-stringified in multipart body', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    const transformed = (await pipe.transform(
      {
        leadName: 'Marie Client',
        company: 'Entreprise Test',
        email: 'marie@test.cm',
        phone: '+237677001122',
        items: JSON.stringify([
          {
            productId: 'prod-abc',
            quantity: '250',
            specValues: { format: 'A4' },
            designFileIndex: 0,
            designFileName: 'carte.pdf',
          },
        ]),
      },
      { type: 'body', metatype: PublicQuoteRequestDto },
    )) as PublicQuoteRequestDto;

    expect(transformed.items).toHaveLength(1);
    expect(transformed.items?.[0]).toEqual(
      expect.objectContaining({
        productId: 'prod-abc',
        quantity: 250,
        specValues: { format: 'A4' },
        designFileIndex: 0,
        designFileName: 'carte.pdf',
      }),
    );
  });
});
