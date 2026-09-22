import { Field, InputType, OmitType, PartialType } from '@nestjs/graphql';
import { IsEnum, IsOptional, IsString } from 'class-validator';

import { Currency } from '@/common/enums';
import { IsTimeZone } from '@/common/validators/is-time-zone.validator';

import { CreateUserInput } from './create-user.input';

/**
 * `lastName` y `currency` se excluyen del PartialType y se redeclaran sin
 * defaultValue a proposito. Heredarlos de Create haria que omitirlos en un
 * update escribiera "" y USD, borrando el apellido y reseteando la moneda
 * (UsersService.update es un passthrough a TypeORM).
 */
@InputType()
export class UpdateUserInput extends PartialType(
  OmitType(CreateUserInput, [
    'password',
    'email',
    'lastName',
    'currency',
  ] as const),
) {
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  lastName?: string;

  @Field(() => Currency, { nullable: true })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  /** Zona IANA del dispositivo, p. ej. America/Guatemala. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}
