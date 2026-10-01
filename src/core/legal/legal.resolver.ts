import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { Public } from '@/core/auth/decorators/public.decorator';
import { User } from '@/core/users/entities/user.entity';

import { AcceptLegalInput } from './dto/accept-legal.input';
import { LegalConsentService } from './legal-consent.service';
import { LegalStatus } from './types/legal-status.type';
import { LegalVersions } from './types/legal-versions.type';

@Resolver()
export class LegalResolver {
  constructor(private readonly legal: LegalConsentService) {}

  /** Publica: la pantalla de registro manda estas versiones al aceptar. */
  @Public()
  @Query(() => LegalVersions)
  legalVersions(): LegalVersions {
    return this.legal.currentVersions();
  }

  @Query(() => LegalStatus)
  legalStatus(@CurrentUser() user: User): Promise<LegalStatus> {
    return this.legal.status(user.id);
  }

  @Mutation(() => LegalStatus)
  acceptLegal(
    @CurrentUser() user: User,
    @Args('input') input: AcceptLegalInput,
  ): Promise<LegalStatus> {
    return this.legal.accept(user.id, input);
  }
}
