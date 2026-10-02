import { Field, InputType, PartialType } from '@nestjs/graphql';
import { IsBoolean, IsOptional } from 'class-validator';

import { CreateReminderInput } from './create-reminder.input';

/** Parche parcial: lo ausente se conserva, `note` y `amount` en null se borran. */
@InputType()
export class UpdateReminderInput extends PartialType(CreateReminderInput) {
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
