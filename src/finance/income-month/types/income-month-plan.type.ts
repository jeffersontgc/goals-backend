import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';

import { IncomeCategory, IncomeMonthStatus } from '@/common/enums';

/** Un ingreso tal como aplica a un mes concreto, con su estado de ese mes. */
@ObjectType()
export class IncomeMonthPlanItem {
  @Field(() => ID)
  incomeUuid!: string;

  @Field()
  name!: string;

  /** Monto congelado si el mes ya se marco; el vigente de la plantilla si no. */
  @Field(() => Float)
  amount!: number;

  @Field(() => Int, { nullable: true })
  receiveDay?: number | null;

  @Field(() => IncomeCategory)
  category!: IncomeCategory;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field()
  notifyEnabled!: boolean;

  @Field(() => IncomeMonthStatus)
  status!: IncomeMonthStatus;

  @Field(() => Date, { nullable: true })
  receivedAt?: Date | null;
}

@ObjectType()
export class IncomeMonthPlan {
  @Field()
  monthKey!: string;

  @Field(() => [IncomeMonthPlanItem])
  items!: IncomeMonthPlanItem[];
}
