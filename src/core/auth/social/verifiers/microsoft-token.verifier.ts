import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JWTVerifyGetKey } from 'jose';

import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

import {
  MICROSOFT_CONSUMERS_TENANT_ID,
  MICROSOFT_ISSUER,
  MICROSOFT_JWKS,
} from '../social-auth.constants';
import {
  SocialProfile,
  SocialTokenInput,
  SocialTokenVerifier,
} from '../social-token-verifier';
import { readStringClaim, splitFullName } from '../social-token.helpers';
import { verifyProviderJwt } from '../verify-provider-jwt';

/**
 * Solo cuentas Microsoft personales (tenant `consumers`). Un id_token de un
 * tenant de organizacion tiene otro emisor y se rechaza.
 */
@Injectable()
export class MicrosoftTokenVerifier implements SocialTokenVerifier {
  readonly provider = AuthProvider.MICROSOFT;
  private readonly logger = new Logger(MicrosoftTokenVerifier.name);
  private readonly clientId: string;

  constructor(
    config: ConfigService,
    @Inject(MICROSOFT_JWKS) private readonly jwks: JWTVerifyGetKey,
  ) {
    this.clientId = config.get<string>('MICROSOFT_CLIENT_ID') ?? '';
  }

  isEnabled(): boolean {
    return this.clientId.length > 0;
  }

  async verify(input: SocialTokenInput): Promise<SocialProfile> {
    const payload = await verifyProviderJwt(
      input.token,
      this.jwks,
      { issuer: MICROSOFT_ISSUER, audience: this.clientId },
      this.logger,
    );
    // Redundante con el emisor, pero es el claim que Microsoft documenta para
    // distinguir cuentas personales.
    if (payload.tid !== MICROSOFT_CONSUMERS_TENANT_ID) {
      throw new UnauthorizedException('Invalid social token');
    }

    const fromFullName = splitFullName(readStringClaim(payload.name));
    return {
      email: readStringClaim(payload.email) ?? null,
      firstName: readStringClaim(payload.given_name) ?? fromFullName.firstName,
      lastName: readStringClaim(payload.family_name) ?? fromFullName.lastName,
    };
  }
}
