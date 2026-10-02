import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

import { ReminderDeliveryKind } from '../reminder.enums';
import { Reminder } from './reminder.entity';

/**
 * Aviso enviado. La unicidad (reminderId, occurrenceDate, kind) es la garantia
 * de no duplicar: se reclama con INSERT ... ON CONFLICT DO NOTHING antes de enviar.
 */
@Entity('reminder_deliveries')
@Unique('uq_reminder_delivery', ['reminderId', 'occurrenceDate', 'kind'])
@Index('idx_reminder_deliveries_user_sent', ['userId', 'sentAt'])
@Check('chk_reminder_deliveries_kind', `"kind" IN ('advance', 'due_day')`)
export class ReminderDelivery {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int' })
  reminderId!: number;

  @ManyToOne(() => Reminder, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reminderId' })
  reminder!: Reminder;

  /** Fecha de vencimiento a la que se refiere el aviso, YYYY-MM-DD. */
  @Column({ type: 'date' })
  occurrenceDate!: string;

  @Column({ type: 'text' })
  kind!: ReminderDeliveryKind;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  sentAt!: Date;
}
