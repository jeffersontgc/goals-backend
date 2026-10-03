import { Field, InputType, OmitType, PartialType } from '@nestjs/graphql';
import { IsBoolean, IsOptional } from 'class-validator';

import { CreateIncomeInput } from './create-income.input';

@InputType()
export class UpdateIncomeInput extends PartialType(
  OmitType(CreateIncomeInput, [
    'activeFromMonth',
    'idempotencyKey',
    'notifyEnabled',
  ] as const),
) {
  /**
   * Se redeclara sin defaultValue a proposito. Heredarlo de Create haria que
   * omitir el campo lo pusiera en false, apagando el aviso en cada edicion.
   */
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  notifyEnabled?: boolean;
}
