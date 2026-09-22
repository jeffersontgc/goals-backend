import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PushToken } from './entities/push-token.entity';
import { PushNotificationsListener } from './push-notifications.listener';
import { PushNotificationsResolver } from './push-notifications.resolver';
import { PushNotificationsService } from './push-notifications.service';
import { PushRemindersRepository } from './push-reminders.repository';
import { PushRemindersService } from './push-reminders.service';

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [
    PushNotificationsService,
    PushNotificationsResolver,
    PushNotificationsListener,
    PushRemindersRepository,
    PushRemindersService,
  ],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
