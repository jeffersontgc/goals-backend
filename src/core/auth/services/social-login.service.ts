import {
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';

import { Currency } from '@/common/enums';
import { SocialLoginInput } from '@/core/auth/dto/social-login.input';
import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';
import { AuthService } from '@/core/auth/services/auth.service';
import { SOCIAL_TOKEN_VERIFIERS } from '@/core/auth/social/social-auth.constants';
import {
  SocialProfile,
  SocialTokenVerifier,
} from '@/core/auth/social/social-token-verifier';
import { AuthPayload } from '@/core/auth/types/auth-payload.type';
import { LegalConsentSource } from '@/core/legal/enums/legal.enums';
import { LegalConsentService } from '@/core/legal/legal-consent.service';
import { User } from '@/core/users/entities/user.entity';
import { UsersService } from '@/core/users/users.service';

/** Bytes de la contrasena aleatoria de las cuentas creadas por login social. */
const RANDOM_PASSWORD_BYTES = 16;

/**
 * Login con Google, Apple, Microsoft o Facebook. Sin tabla de identidades: la
 * persona se identifica por el correo que el proveedor garantiza. Si no hay
 * cuenta con ese correo, se crea por el mismo camino que `register`.
 */
@Injectable()
export class SocialLoginService {
  private readonly logger = new Logger(SocialLoginService.name);
  private readonly verifiersByProvider: ReadonlyMap<
    AuthProvider,
    SocialTokenVerifier
  >;

  constructor(
    @Inject(SOCIAL_TOKEN_VERIFIERS) verifiers: SocialTokenVerifier[],
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly legal: LegalConsentService,
  ) {
    this.verifiersByProvider = new Map(
      verifiers.map((verifier) => [verifier.provider, verifier]),
    );
  }

  async socialLogin(input: SocialLoginInput): Promise<AuthPayload> {
    const verifier = this.verifiersByProvider.get(input.provider);
    if (!verifier?.isEnabled()) {
      throw new UnauthorizedException('Social provider not enabled');
    }

    const profile = await verifier.verify({
      token: input.token,
      nonce: input.nonce,
    });
    const email = profile.email?.trim().toLowerCase();
    // Sin correo no hay a quien asociar la sesion (p. ej. Facebook con cuenta
    // de telefono, o un correo no verificado).
    if (!email) {
      throw new UnauthorizedException('Social account has no verified email');
    }

    const existing = await this.users.findByEmail(email);
    const user =
      existing ?? (await this.createSocialAccount(email, profile, input));
    return this.auth.issueTokens(user);
  }

  private async createSocialAccount(
    email: string,
    profile: SocialProfile,
    input: SocialLoginInput,
  ): Promise<User> {
    // Sin la aceptacion legal no se crea nada. Un usuario existente ya la dejo
    // al darse de alta (o la renueva con acceptLegal), asi que a el no se le pide.
    this.legal.assertProvidedAndCurrent(input);

    // Nadie conoce esta contrasena: `hasPassword = false` deja crear una
    // despues desde changePassword sin pedir la actual.
    const randomPassword = randomBytes(RANDOM_PASSWORD_BYTES).toString('hex');
    const user = await this.auth.createAccount({
      email,
      passwordHash: await this.auth.hashPassword(randomPassword),
      hasPassword: false,
      firstName: profile.firstName ?? input.firstName ?? '',
      lastName: profile.lastName ?? input.lastName,
      currency: input.currency ?? Currency.USD,
      timezone: input.timezone,
      consentSource: LegalConsentSource.SOCIAL_SIGNUP,
      consentPlatform: input.platform,
    });
    this.logger.log(
      `cuenta ${user.uuid} creada por login social (${input.provider})`,
    );
    return user;
  }
}
