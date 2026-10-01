import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';

import { SuccessResponse } from '@/common/types/success-response.type';
import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { AccountDeletionService } from './account-deletion.service';
import { DeleteMyAccountInput } from './dto/delete-my-account.input';

@Resolver()
export class AccountResolver {
  constructor(private readonly accountDeletion: AccountDeletionService) {}

  /** Pide la contrasena: mismo limite que login para no dejar adivinarla. */
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => SuccessResponse)
  deleteMyAccount(
    @CurrentUser() user: User,
    @Args('input') input: DeleteMyAccountInput,
  ): Promise<SuccessResponse> {
    return this.accountDeletion.deleteMyAccount(user, input);
  }
}
