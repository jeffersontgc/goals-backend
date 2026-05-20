import { Query, Resolver } from "@nestjs/graphql";

import { Public } from "@/auth/decorators/public.decorator";

@Public()
@Resolver()
export class HealthResolver {
  @Query(() => String)
  health(): string {
    return "ok";
  }
}
