import { Args, Mutation, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { RegisterPushTokenInput } from "./dto/register-push-token.input";
import { PushNotificationsService } from "./push-notifications.service";

@Resolver()
export class PushNotificationsResolver {
  constructor(private readonly svc: PushNotificationsService) {}

  @Mutation(() => SuccessResponse)
  registerPushToken(
    @CurrentUser() user: User,
    @Args("input") input: RegisterPushTokenInput,
  ): Promise<SuccessResponse> {
    return this.svc.register(user.id, input);
  }

  @Mutation(() => SuccessResponse)
  unregisterPushToken(
    @CurrentUser() _user: User,
    @Args("token") token: string,
  ): Promise<SuccessResponse> {
    return this.svc.unregister(token);
  }
}
