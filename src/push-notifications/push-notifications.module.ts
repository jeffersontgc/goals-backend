import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsResolver } from "./push-notifications.resolver";
import { PushNotificationsService } from "./push-notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [PushNotificationsResolver, PushNotificationsService],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
