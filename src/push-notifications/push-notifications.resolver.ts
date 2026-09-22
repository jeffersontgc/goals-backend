import { Args, Mutation, Resolver } from '@nestjs/graphql';

import {
  SuccessResponse,
  noop,
  ok,
} from '@/common/types/success-response.type';
import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { RegisterPushTokenInput } from './dto/register-push-token.input';
import { PushNotificationsService } from './push-notifications.service';

@Resolver()
export class PushNotificationsResolver {
  constructor(
    private readonly pushNotificationsService: PushNotificationsService,
  ) {}

  @Mutation(() => SuccessResponse)
  async registerPushToken(
    @CurrentUser() user: User,
    @Args('input') input: RegisterPushTokenInput,
  ): Promise<SuccessResponse> {
    const row = await this.pushNotificationsService.register(user.id, {
      token: input.token,
      platform: input.platform,
      deviceName: input.deviceName ?? null,
    });
    return ok(row.uuid);
  }

  @Mutation(() => SuccessResponse)
  async unregisterPushToken(
    @CurrentUser() user: User,
    @Args('token') token: string,
  ): Promise<SuccessResponse> {
    const removed = await this.pushNotificationsService.unregister(
      user.id,
      token,
    );
    return removed
      ? ok()
      : noop('el token no estaba registrado para este usuario');
  }
}
