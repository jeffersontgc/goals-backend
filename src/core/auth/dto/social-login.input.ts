import { Field, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { Currency } from '@/common/enums';
import { IsTimeZone } from '@/common/validators/is-time-zone.validator';
import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';

// Un id_token ronda 1-2 KB; el tope solo evita cargar payloads absurdos.
const MAX_TOKEN_LENGTH = 8192;
const MAX_NONCE_LENGTH = 256;
const MAX_NAME_LENGTH = 100;

@InputType()
export class SocialLoginInput {
  @Field(() => AuthProvider)
  @IsEnum(AuthProvider)
  provider!: AuthProvider;

  /**
   * Google idToken, Apple identityToken, Microsoft id_token, Facebook access
   * token (Android) o authenticationToken JWT (iOS Limited Login).
   */
  @Field()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TOKEN_LENGTH)
  token!: string;

  /** Apple / Facebook Limited Login: nonce en crudo; el token trae su SHA-256. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NONCE_LENGTH)
  nonce?: string;

  /** Apple solo da el nombre la primera vez: lo manda la app. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  firstName?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_NAME_LENGTH)
  lastName?: string;

  /** Solo se usa al crear la cuenta. Por defecto USD. */
  @Field(() => Currency, { nullable: true })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  /** Zona IANA del dispositivo, como en register. Solo al crear; por defecto UTC. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}
