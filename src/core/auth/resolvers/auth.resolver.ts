import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { Public } from '@/core/auth/decorators/public.decorator';
import { ChangePasswordInput } from '@/core/auth/dto/change-password.input';
import { LoginInput } from '@/core/auth/dto/login.input';
import { RegisterInput } from '@/core/auth/dto/register.input';
import { SocialLoginInput } from '@/core/auth/dto/social-login.input';
import { AuthService } from '@/core/auth/services/auth.service';
import { SocialLoginService } from '@/core/auth/services/social-login.service';
import { AuthPayload } from '@/core/auth/types/auth-payload.type';
import { User } from '@/core/users/entities/user.entity';
import { SuccessResponse } from '@/common/types/success-response.type';

@Resolver()
export class AuthResolver {
  constructor(
    private readonly auth: AuthService,
    private readonly socialLoginService: SocialLoginService,
  ) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  register(@Args('input') input: RegisterInput): Promise<AuthPayload> {
    return this.auth.register(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  login(@Args('input') input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  socialLogin(@Args('input') input: SocialLoginInput): Promise<AuthPayload> {
    return this.socialLoginService.socialLogin(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload, { name: 'refreshToken' })
  refresh(@Args('refreshToken') token: string): Promise<AuthPayload> {
    return this.auth.refreshToken(token);
  }

  @Mutation(() => SuccessResponse)
  logout(@CurrentUser() user: User): Promise<SuccessResponse> {
    return this.auth.logout(user.uuid);
  }

  @Mutation(() => SuccessResponse)
  changePassword(
    @CurrentUser() user: User,
    @Args('input') input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    return this.auth.changePassword(user.uuid, input);
  }
}
