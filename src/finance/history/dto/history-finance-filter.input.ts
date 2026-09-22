import { Field, ID, InputType } from '@nestjs/graphql';
import {
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';

import { HistoryFinanceAction } from '@/common/enums';

@InputType()
export class HistoryFinanceFilter {
  @Field(() => [HistoryFinanceAction], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsEnum(HistoryFinanceAction, { each: true })
  actions?: HistoryFinanceAction[];

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  entityUuid?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  monthKey?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
