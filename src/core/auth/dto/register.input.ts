import { Field, InputType } from '@nestjs/graphql';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

import { Currency } from '@/common/enums';
import { IsTimeZone } from '@/common/validators/is-time-zone.validator';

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
}
