import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JWTVerifyGetKey } from 'jose';

import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

import { APPLE_ISSUER, APPLE_JWKS } from '../social-auth.constants';
import {
  SocialProfile,
  SocialTokenInput,
  SocialTokenVerifier,
} from '../social-token-verifier';
import {
  assertNonceMatches,
  isTrueClaim,
  readStringClaim,
} from '../social-token.helpers';
import { verifyProviderJwt } from '../verify-provider-jwt';

/** Sign in with Apple (solo iOS): el identityToken lleva como audiencia el bundle id. */
@Injectable()
export class AppleTokenVerifier implements SocialTokenVerifier {
  readonly provider = AuthProvider.APPLE;
  private readonly logger = new Logger(AppleTokenVerifier.name);
  private readonly bundleId: string;

  constructor(
    config: ConfigService,
    @Inject(APPLE_JWKS) private readonly jwks: JWTVerifyGetKey,
  ) {
    this.bundleId = config.get<string>('APPLE_BUNDLE_ID') ?? '';
  }

  isEnabled(): boolean {
    return this.bundleId.length > 0;
  }

  async verify(input: SocialTokenInput): Promise<SocialProfile> {
    const payload = await verifyProviderJwt(
      input.token,
      this.jwks,
      { issuer: APPLE_ISSUER, audience: this.bundleId },
      this.logger,
    );
    assertNonceMatches(payload.nonce, input.nonce);

    // El correo de relay privado (@privaterelay.appleid.com) tambien vale.
    const email = isTrueClaim(payload.email_verified)
      ? readStringClaim(payload.email)
      : undefined;
    // Apple no incluye el nombre en el token: lo manda la app.
    return { email: email ?? null };
  }
}
