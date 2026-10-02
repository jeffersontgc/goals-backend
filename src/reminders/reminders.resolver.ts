import {
  Args,
  ID,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import { SuccessResponse } from '@/common/types/success-response.type';
import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { CreateReminderInput } from './dto/create-reminder.input';
import { ReminderSettingInput } from './dto/reminder-setting.input';
import { UpdateReminderInput } from './dto/update-reminder.input';
import { Reminder } from './entities/reminder.entity';
import { LinkedReminderSource } from './reminder.enums';
import { RemindersService } from './reminders.service';

const DEFAULT_UPCOMING_DAYS = 30;
const HOUR_MINUTE_LENGTH = 5;

@Resolver(() => Reminder)
export class RemindersResolver {
  constructor(private readonly reminders: RemindersService) {}

  @Query(() => [Reminder], { name: 'reminders' })
  list(@CurrentUser() user: User): Promise<Reminder[]> {
    return this.reminders.list(user);
  }

  @Query(() => [Reminder], { name: 'upcomingReminders' })
  upcoming(
    @CurrentUser() user: User,
    @Args('days', {
      type: () => Int,
      nullable: true,
      defaultValue: DEFAULT_UPCOMING_DAYS,
    })
    days: number | null,
  ): Promise<Reminder[]> {
    return this.reminders.upcoming(user, days ?? DEFAULT_UPCOMING_DAYS);
  }

  @Query(() => Reminder, { name: 'reminder', nullable: true })
  findOne(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<Reminder> {
    return this.reminders.findOne(user, uuid);
  }

  @Query(() => Reminder, { name: 'linkedReminder', nullable: true })
  findLinked(
    @CurrentUser() user: User,
    @Args('source', { type: () => LinkedReminderSource })
    source: LinkedReminderSource,
    @Args('sourceUuid', { type: () => ID }) sourceUuid: string,
  ): Promise<Reminder | null> {
    return this.reminders.findLinked(user, source, sourceUuid);
  }

  @Mutation(() => Reminder)
  createReminder(
    @CurrentUser() user: User,
    @Args('input') input: CreateReminderInput,
  ): Promise<Reminder> {
    return this.reminders.create(user, input);
  }

  @Mutation(() => Reminder)
  updateReminder(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
    @Args('input') input: UpdateReminderInput,
  ): Promise<Reminder> {
    return this.reminders.update(user, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  deleteReminder(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.reminders.remove(user, uuid);
  }

  @Mutation(() => Reminder)
  markReminderDone(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
    @Args('occurrenceDate', { type: () => String }) occurrenceDate: string,
  ): Promise<Reminder> {
    return this.reminders.markDone(user, uuid, occurrenceDate);
  }

  @Mutation(() => Reminder, { name: 'setLinkedReminder', nullable: true })
  setLinked(
    @CurrentUser() user: User,
    @Args('source', { type: () => LinkedReminderSource })
    source: LinkedReminderSource,
    @Args('sourceUuid', { type: () => ID }) sourceUuid: string,
    @Args('setting', { type: () => ReminderSettingInput, nullable: true })
    setting: ReminderSettingInput | null,
  ): Promise<Reminder | null> {
    return this.reminders.setLinked(user, source, sourceUuid, setting);
  }

  @ResolveField(() => String)
  title(@Parent() reminder: Reminder): Promise<string> {
    return this.reminders.titleOf(reminder);
  }

  @ResolveField(() => ID, { nullable: true })
  sourceUuid(@Parent() reminder: Reminder): Promise<string | null> {
    return this.reminders.sourceUuidOf(reminder);
  }

  /** Postgres devuelve `HH:mm:ss`; el contrato es `HH:mm`. */
  @ResolveField(() => String)
  notifyTime(@Parent() reminder: Reminder): string {
    return reminder.notifyTime.slice(0, HOUR_MINUTE_LENGTH);
  }

  @ResolveField(() => String, { nullable: true })
  nextOccurrence(
    @Parent() reminder: Reminder,
    @CurrentUser() user: User,
  ): Promise<string | null> {
    return this.reminders.nextOccurrence(reminder, user.timezone);
  }

  @ResolveField(() => Date, { nullable: true })
  nextAlertAt(
    @Parent() reminder: Reminder,
    @CurrentUser() user: User,
  ): Promise<Date | null> {
    return this.reminders.nextAlertAt(reminder, user.timezone);
  }
}
