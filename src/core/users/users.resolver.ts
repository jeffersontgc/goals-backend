import { NotFoundException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';

import { UpdateUserInput } from './dto/update-user.input';
import { User } from './entities/user.entity';
import { UsersService } from './users.service';

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly users: UsersService) {}

  @Query(() => User, { name: 'me' })
  me(@CurrentUser() current: User): User {
    return current;
  }

  @Mutation(() => User)
  async updateMe(
    @CurrentUser() current: User,
    @Args('input') input: UpdateUserInput,
  ): Promise<User> {
    const updated = await this.users.update(current.uuid, input);
    if (!updated) throw new NotFoundException();
    return updated;
  }
}
