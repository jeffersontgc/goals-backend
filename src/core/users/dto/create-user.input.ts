import { Field, InputType } from '@nestjs/graphql';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

import { Currency } from '@/common/enums';

@InputType()
export class CreateUserInput {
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
}
