import { ArgsType, Field, Float } from '@nestjs/graphql';
import { IsNumber, Min } from 'class-validator';

/**
 * ArgsType y no un `@Args('amount')` suelto: el ValidationPipe no valida
 * argumentos primitivos, y `@Min(0)` no se aplicaria.
 */
@ArgsType()
export class SetOpeningBalanceArgs {
  @Field(() => Float)
  @IsNumber()
  @Min(0)
  amount!: number;
}
