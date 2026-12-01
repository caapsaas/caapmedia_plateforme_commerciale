import { Module } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { ContactsController } from './contacts.controller';
import { JwtModule } from '@nestjs/jwt';
import { ContactJwtStrategy } from 'src/common/auth/strategies/contact-jwt.strategy';
import { EmailService } from 'src/common/utils/email/email.service';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { ProformasModule } from '../proformas/proformas.module';
import { InvoicesModule } from 'src/ecommerce/invoices/invoices.module';
import { CreditNotesModule } from 'src/ecommerce/credit-notes/credit-notes.module';

@Module({
  imports: [
    JwtModule.register({
      // Ces valeurs devraient être dans un fichier de configuration
      secret: process.env.JWT_SECRET || 'your-secret-key',
      signOptions: { expiresIn: '1d' },
    }),
    NotificationsModule,
    ProformasModule,
    InvoicesModule,
    CreditNotesModule,
  ],
  controllers: [ContactsController],
  providers: [ContactsService, ContactJwtStrategy, EmailService],
  exports: [ContactsService], // Exporter le service pour qu'il soit utilisable par d'autres modules
})
export class ContactsModule {}
