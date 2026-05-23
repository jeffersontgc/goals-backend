import { Args, Mutation, Resolver } from "@nestjs/graphql";
import { Throttle } from "@nestjs/throttler";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { Public } from "@/auth/decorators/public.decorator";
import { ChangePasswordInput } from "@/auth/dto/change-password.input";
import { LoginInput } from "@/auth/dto/login.input";
import { LoginWithGoogleInput } from "@/auth/dto/login-with-google.input";
import { RegisterInput } from "@/auth/dto/register.input";
import { RequestPasswordResetInput } from "@/auth/dto/request-password-reset.input";
import { ResetPasswordInput } from "@/auth/dto/reset-password.input";
import { AuthService } from "@/auth/services/auth.service";
import { AuthPayload } from "@/auth/types/auth-payload.type";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

@Resolver()
export class AuthResolver {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  register(@Args("input") input: RegisterInput): Promise<AuthPayload> {
    return this.auth.register(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  login(@Args("input") input: LoginInput): Promise<AuthPayload> {
    return this.auth.login(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload)
  loginWithGoogle(@Args("input") input: LoginWithGoogleInput): Promise<AuthPayload> {
    return this.auth.loginWithGoogle(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => AuthPayload, { name: "refreshToken" })
  refresh(@Args("refreshToken") token: string): Promise<AuthPayload> {
    return this.auth.refreshToken(token);
  }

  @Mutation(() => SuccessResponse)
  logout(@CurrentUser() user: User): Promise<SuccessResponse> {
    return this.auth.logout(user.uuid);
  }

  @Mutation(() => SuccessResponse)
  changePassword(
    @CurrentUser() user: User,
    @Args("input") input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    return this.auth.changePassword(user.uuid, input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Mutation(() => SuccessResponse)
  requestPasswordReset(
    @Args("input") input: RequestPasswordResetInput,
  ): Promise<SuccessResponse> {
    return this.auth.requestPasswordReset(input);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Mutation(() => SuccessResponse)
  resetPassword(@Args("input") input: ResetPasswordInput): Promise<SuccessResponse> {
    return this.auth.resetPassword(input);
  }
}
