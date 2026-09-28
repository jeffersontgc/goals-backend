import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

export interface SocialTokenInput {
  token: string;
  /** Nonce en crudo; el token del proveedor trae su SHA-256. */
  nonce?: string;
}

/** Lo que el proveedor garantiza de la persona, ya verificado. */
export interface SocialProfile {
  /** null cuando el proveedor no expone un correo confirmado. */
  email: string | null;
  firstName?: string;
  lastName?: string;
}

/**
 * Un verificador por proveedor. `SocialLoginService` elige el suyo por
 * `provider`; ninguno sabe de usuarios ni de tokens propios.
 *
 * `verify` lanza `UnauthorizedException` si el token no es valido.
 */
export abstract class SocialTokenVerifier {
  abstract readonly provider: AuthProvider;
  /** false si faltan las credenciales del proveedor en el entorno. */
  abstract isEnabled(): boolean;
  abstract verify(input: SocialTokenInput): Promise<SocialProfile>;
}
