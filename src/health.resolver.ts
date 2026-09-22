import { Query, Resolver } from '@nestjs/graphql';

import { Public } from '@/core/auth/decorators/public.decorator';

@Public()
@Resolver()
export class HealthResolver {
  @Query(() => String)
  health(): string {
    return 'ok';
  }
}
