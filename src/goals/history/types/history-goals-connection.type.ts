import { Field, ObjectType } from '@nestjs/graphql';

import { PageInfo } from '@/common/dto/cursor-pagination.input';

import { HistoryGoalsEntry } from '../entities/history-goal.entity';

@ObjectType()
export class HistoryGoalsConnection {
  @Field(() => [HistoryGoalsEntry])
  nodes!: HistoryGoalsEntry[];

  @Field(() => PageInfo)
  pageInfo!: PageInfo;
}
