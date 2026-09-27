import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import GraphQLJSON from 'graphql-type-json';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { HistoryFinanceAction } from '@/common/enums';

@Entity('history_finance')
@Index('idx_hf_user_occurredAt', ['userId', 'occurredAt'])
@Index('idx_hf_user_action_occurredAt', ['userId', 'action', 'occurredAt'])
@Index('idx_hf_user_monthKey_occurredAt', ['userId', 'monthKey', 'occurredAt'])
@Index('idx_hf_user_entity_occurredAt', ['userId', 'entityId', 'occurredAt'])
@ObjectType()
export class HistoryFinanceEntry {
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

  @Field(() => HistoryFinanceAction)
  @Column({ type: 'text' })
  action!: HistoryFinanceAction;

  @Column({ type: 'int', nullable: true })
  entityId?: number | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  entityName?: string | null;

  /** Snapshot del uuid publico del gasto o ingreso. */
  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  entityUuid?: string | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  amount?: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'char', length: 7, nullable: true })
  monthKey?: string | null;

  @Field(() => GraphQLJSON, { nullable: true })
  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown> | null;
}
