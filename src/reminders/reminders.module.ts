import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UsersConfigModule } from '@/core/users-config/users-config.module';
import { UsersModule } from '@/core/users/users.module';
import { FinanceReminderReaderModule } from '@/finance/reminders-reader/finance-reminder-reader.module';
import { PushNotificationsModule } from '@/push-notifications/push-notifications.module';

import { ReminderDelivery } from './entities/reminder-delivery.entity';
import { Reminder } from './entities/reminder.entity';
import { REMINDER_CLOCK, systemReminderClock } from './reminder-clock';
import { ReminderDeliveriesRepository } from './reminder-deliveries.repository';
import { RemindersListener } from './reminders.listener';
import { RemindersRepository } from './reminders.repository';
import { RemindersResolver } from './reminders.resolver';
import { RemindersScheduler } from './reminders.scheduler';
import { RemindersService } from './reminders.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Reminder, ReminderDelivery]),
    FinanceReminderReaderModule,
    UsersModule,
    UsersConfigModule,
    PushNotificationsModule,
  ],
  providers: [
    RemindersService,
    RemindersResolver,
    RemindersScheduler,
    RemindersListener,
    RemindersRepository,
    ReminderDeliveriesRepository,
    { provide: REMINDER_CLOCK, useValue: systemReminderClock },
  ],
  exports: [
    RemindersService,
    RemindersRepository,
    ReminderDeliveriesRepository,
    REMINDER_CLOCK,
  ],
})
export class RemindersModule {}
