import { NotFoundException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { UpdateUsersConfigInput } from './dto/update-users-config.input';
import { UsersConfig } from './entities/users-config.entity';
import { UsersConfigService } from './users-config.service';

@Resolver(() => UsersConfig)
export class UsersConfigResolver {
  constructor(private readonly service: UsersConfigService) {}

  @Query(() => UsersConfig)
  async myConfig(@CurrentUser() user: User): Promise<UsersConfig> {
    const config = await this.service.findByUserUuid(user.uuid);
    if (!config) throw new NotFoundException();
    return config;
  }

  @Mutation(() => UsersConfig)
  updateMyConfig(
    @CurrentUser() user: User,
    @Args('input') input: UpdateUsersConfigInput,
  ): Promise<UsersConfig> {
    return this.service.update(user.uuid, input);
  }
}
