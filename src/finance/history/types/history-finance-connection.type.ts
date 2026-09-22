import { Field, ObjectType } from '@nestjs/graphql';

import { PageInfo } from '@/common/dto/cursor-pagination.input';

import { HistoryFinanceEntry } from '../entities/history-finance.entity';

@ObjectType()
export class HistoryFinanceConnection {
  @Field(() => [HistoryFinanceEntry])
  nodes!: HistoryFinanceEntry[];

  @Field(() => PageInfo)
  pageInfo!: PageInfo;
}
