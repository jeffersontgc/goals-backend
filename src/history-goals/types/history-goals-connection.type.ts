import { Field, Int, ObjectType } from "@nestjs/graphql";

import { HistoryGoalsEntry } from "../entities/history-goal.entity";

@ObjectType()
export class HistoryGoalsConnection {
  @Field(() => [HistoryGoalsEntry])
  data!: HistoryGoalsEntry[];

  @Field(() => Int)
  total!: number;

  @Field(() => Int)
  currentPage!: number;

  @Field(() => Int, { nullable: true })
  prevPage!: number | null;

  @Field(() => Int, { nullable: true })
  nextPage!: number | null;
}
