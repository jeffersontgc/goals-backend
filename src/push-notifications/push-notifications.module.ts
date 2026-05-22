import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsCron } from "./push-notifications.cron";
import { PushNotificationsListener } from "./push-notifications.listener";
import { PushNotificationsResolver } from "./push-notifications.resolver";
import { PushNotificationsService } from "./push-notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [
    PushNotificationsResolver,
    PushNotificationsService,
    PushNotificationsListener,
    PushNotificationsCron,
  ],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
