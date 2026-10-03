import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

import {
  ExpenseCategory,
  IncomeCategory,
  OneOffMovementType,
} from '@/common/enums';
import { IsCalendarDate } from '@/common/validators/is-calendar-date.validator';

import { HasCategoryForType } from './category-for-type.validator';

@InputType()
export class CreateOneOffMovementInput {
  @Field(() => OneOffMovementType)
  @IsEnum(OneOffMovementType)
  @HasCategoryForType()
  type!: OneOffMovementType;

  @Field()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  /** Dia exacto, YYYY-MM-DD. No puede ser futuro en la zona del usuario. */
  @Field(() => String)
  @IsCalendarDate()
  date!: string;

  /** Obligatoria si type = EXPENSE; prohibida si es INCOME. */
  @Field(() => ExpenseCategory, { nullable: true })
  @IsOptional()
  @IsEnum(ExpenseCategory)
  expenseCategory?: ExpenseCategory;

  /** Obligatoria si type = INCOME; prohibida si es EXPENSE. */
  @Field(() => IncomeCategory, { nullable: true })
  @IsOptional()
  @IsEnum(IncomeCategory)
  incomeCategory?: IncomeCategory;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;

  /**
   * UUID que genera el app por intento de envio y reutiliza en los reintentos
   * de ese mismo intento. Dos envios con la misma llave crean UNA sola fila.
   * Opcional: las versiones del app que no la mandan crean como siempre.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;
}
