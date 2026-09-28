import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

import { ExpenseCategory, IncomeCategory } from '@/common/enums';
import { IsCalendarDate } from '@/common/validators/is-calendar-date.validator';

/**
 * Patch: ausente = no tocar; null en `notes` = vaciar; null en un obligatorio =
 * no tocar. El tipo NO se edita: un gasto no se convierte en ingreso (se borra y
 * se crea otro), asi la categoria siempre es del tipo guardado.
 */
@InputType()
export class UpdateOneOffMovementInput {
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string | null;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsCalendarDate()
  date?: string | null;

  @Field(() => ExpenseCategory, { nullable: true })
  @IsOptional()
  @IsEnum(ExpenseCategory)
  expenseCategory?: ExpenseCategory | null;

  @Field(() => IncomeCategory, { nullable: true })
  @IsOptional()
  @IsEnum(IncomeCategory)
  incomeCategory?: IncomeCategory | null;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
}
