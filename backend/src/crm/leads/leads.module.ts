// src/crm/leads/leads.module.ts
import { Module } from '@nestjs/common';
import { LeadsService } from './leads.service';
import { LeadsController } from './leads.controller';
import { ContactsModule } from '../contacts/contacts.module';
import { NotificationsModule } from '../../notifications/notifications.module';

@Module({
  imports: [ContactsModule, NotificationsModule],
  controllers: [LeadsController],
  providers: [LeadsService],
})
export class LeadsModule {}
