import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { JWTVerifyGetKey } from 'jose';

import { getErrorClassName } from '@/common/utils/log-safety.util';
import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

import {
  FACEBOOK_GRAPH_TIMEOUT_MS,
  FACEBOOK_GRAPH_URL,
  FACEBOOK_ISSUER,
  FACEBOOK_JWKS,
} from '../social-auth.constants';
import {
  SocialProfile,
  SocialTokenInput,
  SocialTokenVerifier,
} from '../social-token-verifier';
import {
  assertNonceMatches,
  readStringClaim,
  splitFullName,
} from '../social-token.helpers';
import { verifyProviderJwt } from '../verify-provider-jwt';
import {
  isCompactJwt,
  parseDebugToken,
  parseMe,
} from './facebook-graph.helpers';

/**
 * Dos formatos:
 * - iOS Limited Login: authenticationToken JWT (OIDC) -> se verifica con JWKS.
 * - Android: access token opaco -> se valida con `debug_token` usando el app
 *   token y luego se lee `/me`.
 * Facebook solo expone correos confirmados.
 */
@Injectable()
export class FacebookTokenVerifier implements SocialTokenVerifier {
  readonly provider = AuthProvider.FACEBOOK;
  private readonly logger = new Logger(FacebookTokenVerifier.name);
  private readonly appId: string;
  private readonly appSecret: string;

  constructor(
    config: ConfigService,
    @Inject(FACEBOOK_JWKS) private readonly jwks: JWTVerifyGetKey,
  ) {
    this.appId = config.get<string>('FACEBOOK_APP_ID') ?? '';
    this.appSecret = config.get<string>('FACEBOOK_APP_SECRET') ?? '';
  }

  isEnabled(): boolean {
    return this.appId.length > 0;
  }

  verify(input: SocialTokenInput): Promise<SocialProfile> {
    return isCompactJwt(input.token)
      ? this.verifyLimitedLoginJwt(input)
      : this.verifyAccessToken(input.token);
  }

  private async verifyLimitedLoginJwt(
    input: SocialTokenInput,
  ): Promise<SocialProfile> {
    const payload = await verifyProviderJwt(
      input.token,
      this.jwks,
      { issuer: FACEBOOK_ISSUER, audience: this.appId },
      this.logger,
    );
    assertNonceMatches(payload.nonce, input.nonce);

    const fromFullName = splitFullName(readStringClaim(payload.name));
    return {
      email: readStringClaim(payload.email) ?? null,
      firstName: readStringClaim(payload.given_name) ?? fromFullName.firstName,
      lastName: readStringClaim(payload.family_name) ?? fromFullName.lastName,
    };
  }

  private async verifyAccessToken(accessToken: string): Promise<SocialProfile> {
    // El access token opaco solo se puede validar con el secreto de la app.
    if (!this.appSecret) {
      throw new UnauthorizedException('Social provider not enabled');
    }

    const debug = parseDebugToken(
      await this.getGraph('/debug_token', {
        input_token: accessToken,
        access_token: `${this.appId}|${this.appSecret}`,
      }),
    );
    // Un token valido emitido para OTRA app se rechaza (token substitution).
    if (!debug.isValid || debug.appId !== this.appId) {
      this.logger.warn('access token rechazado por debug_token');
      throw new UnauthorizedException('Invalid social token');
    }

    const me = parseMe(
      await this.getGraph('/me', {
        fields: 'id,email,first_name,last_name',
        access_token: accessToken,
        appsecret_proof: createHmac('sha256', this.appSecret)
          .update(accessToken)
          .digest('hex'),
      }),
    );
    if (!me.id || me.id !== debug.userId) {
      throw new UnauthorizedException('Invalid social token');
    }
    return {
      email: me.email ?? null,
      firstName: me.firstName,
      lastName: me.lastName,
    };
  }

  private async getGraph(
    path: string,
    params: Record<string, string>,
  ): Promise<unknown> {
    const url = `${FACEBOOK_GRAPH_URL}${path}?${new URLSearchParams(params).toString()}`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(FACEBOOK_GRAPH_TIMEOUT_MS),
      });
    } catch (error) {
      // Solo la clase del error: la URL de la peticion lleva el access token.
      this.logger.error(
        `Graph API ${path} sin respuesta (${getErrorClassName(error)})`,
      );
      throw new UnauthorizedException('Invalid social token');
    }
    if (!response.ok) {
      this.logger.warn(`Graph API ${path} respondio ${response.status}`);
      throw new UnauthorizedException('Invalid social token');
    }
    const body: unknown = await response.json();
    return body;
  }
}
