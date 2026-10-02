import { Field, Float, HideField, ID, Int, ObjectType } from '@nestjs/graphql';
import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

import { ReminderKind, ReminderRepeat } from '../reminder.enums';

/**
 * Recordatorio de pago o cobro. Independiente (con titulo, repeticion y fecha
 * ancla) o ligado a un gasto/ingreso fijo (`sourceId`, el nombre se lee vivo).
 * `title`, `sourceUuid`, `nextOccurrence` y `nextAlertAt` los resuelve el resolver.
 */
@Entity('reminders')
@Index('idx_reminders_user_enabled', ['userId', 'isEnabled'])
@Index('uq_reminders_linked_source', ['kind', 'sourceId'], {
  unique: true,
  where: '"sourceId" IS NOT NULL AND "deletedAt" IS NULL',
})
@Check('chk_reminders_kind', `"kind" IN ('standalone', 'expense', 'income')`)
@Check('chk_reminders_amount_positive', '"amount" IS NULL OR "amount" > 0')
@Check(
  'chk_reminders_repeat',
  `"repeat" IS NULL OR "repeat" IN ('once', 'weekly', 'monthly', 'yearly')`,
)
@Check('chk_reminders_lead_days', '"leadDays" BETWEEN 0 AND 30')
@Check(
  'chk_reminders_shape',
  `("kind" = 'standalone' AND "sourceId" IS NULL AND "title" IS NOT NULL AND "repeat" IS NOT NULL AND "anchorDate" IS NOT NULL) OR ("kind" <> 'standalone' AND "sourceId" IS NOT NULL AND "repeat" IS NULL AND "anchorDate" IS NULL)`,
)
@ObjectType()
export class Reminder {
  @HideField()
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @HideField()
  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Field(() => ReminderKind)
  @Column({ type: 'text' })
  kind!: ReminderKind;

  /** `fixed_expenses.id` o `incomes.id`; null si es independiente. */
  @HideField()
  @Column({ type: 'int', nullable: true })
  sourceId: number | null = null;

  /** Obligatorio si es independiente; en los ligados se lee del origen. */
  @Column({ type: 'text', nullable: true })
  title: string | null = null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  note: string | null = null;

  /** Solo independientes; informativo, no toca el balance (numeric como string). */
  @Field(() => Float, { nullable: true })
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  amount: string | null = null;

  @Field(() => ReminderRepeat, { nullable: true })
  @Column({ type: 'text', nullable: true })
  repeat: ReminderRepeat | null = null;

  /** Dia del calendario YYYY-MM-DD; es un dia, no un instante. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'date', nullable: true })
  anchorDate: string | null = null;

  @Field(() => Int)
  @Column({ type: 'smallint' })
  leadDays!: number;

  /** Hora local del usuario; Postgres la devuelve como `HH:mm:ss`. */
  @Field(() => String)
  @Column({ type: 'time', default: '09:00:00' })
  notifyTime!: string;

  @Field()
  @Column({ type: 'boolean', default: true })
  isEnabled!: boolean;

  /** Toda ocurrencia <= esta fecha esta hecha. En `once` marca el fin. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'date', nullable: true })
  doneThrough: string | null = null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date;
}
