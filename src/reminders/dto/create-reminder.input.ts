import { Field, Float, InputType, Int } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { IsCalendarDate } from '@/common/validators/is-calendar-date.validator';

import { ReminderRepeat } from '../reminder.enums';
import {
  MAX_LEAD_DAYS,
  MIN_LEAD_DAYS,
  NOTE_MAX_LENGTH,
  NOTIFY_TIME_MESSAGE,
  NOTIFY_TIME_PATTERN,
  TITLE_MAX_LENGTH,
  TITLE_MIN_LENGTH,
} from '../reminder-input.constants';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

@InputType()
export class CreateReminderInput {
  @Field()
  @Transform(trimString)
  @IsString()
  @Length(TITLE_MIN_LENGTH, TITLE_MAX_LENGTH)
  title!: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsPositive()
  amount?: number;

  @Field(() => ReminderRepeat)
  @IsEnum(ReminderRepeat)
  repeat!: ReminderRepeat;

  /** Dia del calendario YYYY-MM-DD. */
  @Field(() => String)
  @IsCalendarDate()
  anchorDate!: string;

  @Field(() => Int)
  @IsInt()
  @Min(MIN_LEAD_DAYS)
  @Max(MAX_LEAD_DAYS)
  leadDays!: number;

  /** Hora local HH:mm; por defecto 09:00. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(NOTIFY_TIME_PATTERN, { message: NOTIFY_TIME_MESSAGE })
  notifyTime?: string;
}
