import { Field, ID, InputType } from '@nestjs/graphql';
import {
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsUUID,
} from 'class-validator';

import { HistoryGoalsAction } from '@/common/enums';

@InputType()
export class HistoryGoalsFilter {
  @Field(() => [HistoryGoalsAction], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsEnum(HistoryGoalsAction, { each: true })
  actions?: HistoryGoalsAction[];

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  goalUuid?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
