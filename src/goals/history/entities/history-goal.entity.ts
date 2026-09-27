import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import GraphQLJSON from 'graphql-type-json';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { HistoryGoalsAction } from '@/common/enums';

@Entity('history_goals')
@Index('idx_hg_user_occurredAt', ['userId', 'occurredAt'])
@Index('idx_hg_user_action_occurredAt', ['userId', 'action', 'occurredAt'])
@Index('idx_hg_user_goal_occurredAt', ['userId', 'goalId', 'occurredAt'])
@ObjectType()
export class HistoryGoalsEntry {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Field()
  // Precision 3 (milisegundos) a proposito: es lo que un Date de JS puede
  // representar, y el cursor de paginacion se codifica desde un Date. Con
  // microsegundos, el cursor perdia precision al hacer el viaje de ida y
  // vuelta y la pagina siguiente se saltaba entradas del mismo milisegundo.
  @CreateDateColumn({ type: 'timestamptz', precision: 3, name: 'occurredAt' })
  occurredAt!: Date;

  @Field(() => HistoryGoalsAction)
  @Column({ type: 'text' })
  action!: HistoryGoalsAction;

  @Column({ type: 'int', nullable: true })
  goalId?: number | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  goalName?: string | null;

  /** Snapshot del uuid publico de la meta, para que el cliente pueda enlazar. */
  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  goalUuid?: string | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  amount?: string | null;

  @Column({ type: 'int', nullable: true })
  transactionId?: number | null;

  /** Snapshot del uuid publico de la transaccion. */
  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  transactionUuid?: string | null;

  @Field(() => GraphQLJSON, { nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown> | null;
}
