import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, TokenPayload } from 'google-auth-library';

import { getErrorClassName } from '@/common/utils/log-safety.util';
import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

import { GOOGLE_ISSUERS, GOOGLE_OAUTH_CLIENT } from '../social-auth.constants';
import {
  SocialProfile,
  SocialTokenInput,
  SocialTokenVerifier,
} from '../social-token-verifier';
import { parseCsvList } from '../social-token.helpers';

/**
 * Google Sign-In. La audiencia es una lista porque cada plataforma (web, iOS,
 * Android) tiene su propio client id.
 */
@Injectable()
export class GoogleTokenVerifier implements SocialTokenVerifier {
  readonly provider = AuthProvider.GOOGLE;
  private readonly logger = new Logger(GoogleTokenVerifier.name);
  private readonly clientIds: string[];

  constructor(
    config: ConfigService,
    @Inject(GOOGLE_OAUTH_CLIENT) private readonly client: OAuth2Client,
  ) {
    this.clientIds = parseCsvList(config.get<string>('GOOGLE_CLIENT_IDS'));
  }

  isEnabled(): boolean {
    return this.clientIds.length > 0;
  }

  async verify(input: SocialTokenInput): Promise<SocialProfile> {
    const payload = await this.verifyIdToken(input.token);
    // verifyIdToken ya valida el emisor; se repite por si la libreria cambia
    // sus valores por defecto.
    if (!payload.iss || !GOOGLE_ISSUERS.includes(payload.iss)) {
      throw new UnauthorizedException('Invalid social token');
    }
    if (payload.email_verified !== true) {
      throw new UnauthorizedException('Email not verified by provider');
    }
    return {
      email: payload.email ?? null,
      firstName: payload.given_name,
      lastName: payload.family_name,
    };
  }

  private async verifyIdToken(idToken: string): Promise<TokenPayload> {
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientIds,
      });
      const payload = ticket.getPayload();
      if (!payload) throw new Error('empty payload');
      return payload;
    } catch (error) {
      // Nunca el mensaje: google-auth-library mete ahi el payload del token
      // (correo, nombre, sub) cuando esta vencido o fuera de hora.
      this.logger.warn(
        `token de Google rechazado (${getErrorClassName(error)})`,
      );
      throw new UnauthorizedException('Invalid social token');
    }
  }
}
