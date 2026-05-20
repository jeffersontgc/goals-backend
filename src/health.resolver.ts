import { Query, Resolver } from "@nestjs/graphql";
import { SkipThrottle } from "@nestjs/throttler";

@SkipThrottle()
@Resolver()
export class HealthResolver {
  @Query(() => String)
  health(): string {
    return "ok";
  }
}
