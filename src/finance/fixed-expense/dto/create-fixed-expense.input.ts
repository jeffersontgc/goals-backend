import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { ExpenseCategory } from '@/common/enums';

@InputType()
export class CreateFixedExpenseInput {
  @Field()
  @IsString()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number;

  @Field(() => ExpenseCategory)
  @IsEnum(ExpenseCategory)
  category!: ExpenseCategory;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;

  @Field({ defaultValue: false })
  @IsBoolean()
  notifyEnabled: boolean = false;

  /** Mes desde el que aplica el gasto, YYYY-MM. Por defecto el mes actual. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'activeFromMonth debe tener formato YYYY-MM',
  })
  activeFromMonth?: string;
}
