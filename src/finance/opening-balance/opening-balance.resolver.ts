import { Args, Float, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { SetOpeningBalanceArgs } from './dto/set-opening-balance.args';
import { OpeningBalanceService } from './opening-balance.service';

@Resolver()
export class OpeningBalanceResolver {
  constructor(private readonly svc: OpeningBalanceService) {}

  /** null = aun no configurado. */
  @Query(() => Float, { nullable: true })
  openingBalance(@CurrentUser() user: User): Promise<number | null> {
    return this.svc.get(user);
  }

  @Mutation(() => Float)
  setOpeningBalance(
    @CurrentUser() user: User,
    @Args() args: SetOpeningBalanceArgs,
  ): Promise<number> {
    return this.svc.set(user, args.amount);
  }
}
