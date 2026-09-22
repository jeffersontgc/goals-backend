import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';

import { ExpenseCategory, ExpenseMonthStatus } from '@/common/enums';

/** Un gasto tal como aplica a un mes concreto, con su estado de ese mes. */
@ObjectType()
export class ExpenseMonthPlanItem {
  @Field(() => ID)
  expenseUuid!: string;

  @Field()
  name!: string;

  /** Monto congelado si el mes ya se marco; el vigente de la plantilla si no. */
  @Field(() => Float)
  amount!: number;

  @Field(() => Int, { nullable: true })
  dueDay?: number | null;

  @Field(() => ExpenseCategory)
  category!: ExpenseCategory;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field()
  notifyEnabled!: boolean;

  @Field(() => ExpenseMonthStatus)
  status!: ExpenseMonthStatus;

  @Field(() => Date, { nullable: true })
  paidAt?: Date | null;
}

@ObjectType()
export class ExpenseMonthPlan {
  @Field()
  monthKey!: string;

  @Field(() => [ExpenseMonthPlanItem])
  items!: ExpenseMonthPlanItem[];
}
