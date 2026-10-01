import { Field, InputType } from '@nestjs/graphql';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { Currency } from '@/common/enums';
import { IsTimeZone } from '@/common/validators/is-time-zone.validator';
import { LegalPlatform } from '@/core/legal/enums/legal.enums';
import {
  LEGAL_VERSION_MAX_LENGTH,
  LEGAL_VERSION_PATTERN,
} from '@/core/legal/legal.constants';

@InputType()
export class RegisterInput {
  @Field()
  @IsEmail()
  email!: string;

  @Field()
  @IsString()
  @MinLength(8)
  password!: string;

  @Field()
  @IsString()
  firstName!: string;

  @Field({ defaultValue: '' })
  @IsOptional()
  @IsString()
  lastName?: string;

  @Field(() => Currency, { defaultValue: Currency.USD })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  /** Zona IANA del dispositivo, p. ej. America/Guatemala. Por defecto UTC. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  /** Version de los terminos que vio y acepto el usuario (de legalVersions). */
  @Field()
  @IsString()
  @MaxLength(LEGAL_VERSION_MAX_LENGTH)
  @Matches(LEGAL_VERSION_PATTERN)
  acceptedTermsVersion!: string;

  /** Version de la politica de privacidad que vio y acepto el usuario. */
  @Field()
  @IsString()
  @MaxLength(LEGAL_VERSION_MAX_LENGTH)
  @Matches(LEGAL_VERSION_PATTERN)
  acceptedPrivacyVersion!: string;

  /** Desde donde acepto lo legal. Se guarda en la evidencia; nulo si falta. */
  @Field(() => LegalPlatform, { nullable: true })
  @IsOptional()
  @IsEnum(LegalPlatform)
  platform?: LegalPlatform;
}
