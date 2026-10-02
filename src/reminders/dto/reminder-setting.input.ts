import { Field, InputType, Int } from '@nestjs/graphql';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

import {
  MAX_LEAD_DAYS,
  MIN_LEAD_DAYS,
  NOTIFY_TIME_MESSAGE,
  NOTIFY_TIME_PATTERN,
} from '../reminder-input.constants';

/** Ajuste del recordatorio de un gasto/ingreso fijo. */
@InputType()
export class ReminderSettingInput {
  @Field(() => Int)
  @IsInt()
  @Min(MIN_LEAD_DAYS)
  @Max(MAX_LEAD_DAYS)
  leadDays!: number;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(NOTIFY_TIME_PATTERN, { message: NOTIFY_TIME_MESSAGE })
  notifyTime?: string;
}
