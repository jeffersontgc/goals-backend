import { Field, ObjectType } from '@nestjs/graphql';

import { User } from '@/core/users/entities/user.entity';

@ObjectType()
export class AuthPayload {
  @Field()
  accessToken!: string;

  @Field()
  refreshToken!: string;

  @Field(() => User)
  user!: User;
}
