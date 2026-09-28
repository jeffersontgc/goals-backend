import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import {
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

import { TransactionType } from '@/common/enums';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { User } from '@/core/users/entities/user.entity';

@Entity('transactions')
@Index('idx_tx_user_createdAt', ['userId', 'createdAt'])
@Index('idx_tx_goal_createdAt', ['goalId', 'createdAt'])
@Index('idx_tx_user_type_createdAt', ['userId', 'type', 'createdAt'])
@Index('uq_tx_user_idempotencyKey', ['userId', 'idempotencyKey'], {
  unique: true,
})
// Un solo ahorro previo vigente por meta. Parcial: tras borrarlo se puede
// volver a agregar. Es la red de seguridad del chequeo en el servicio.
@Index('uq_tx_goal_prior_savings', ['goalId'], {
  unique: true,
  where: `"type" = 'prior_savings' AND "deletedAt" IS NULL`,
})
@ObjectType()
export class Transaction {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int' })
  goalId!: number;

  @ManyToOne(() => Goal, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'goalId' })
  goal!: Goal;

  /**
   * uuid publico de la meta. No es columna: lo rellena el servicio, que ya hace
   * el join. Con @ResolveField seria una consulta por transaccion (N+1).
   */
  @Field(() => ID)
  goalUuid!: string;

  /** Con signo: + abono y ahorro previo, - retiro. */
  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Field(() => TransactionType)
  @Column({ type: 'text' })
  type!: TransactionType;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  note?: string;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  photoUrl?: string;

  /**
   * Llave de idempotencia que genera el app por intento de envio. No se expone:
   * solo sirve para que un reintento devuelva la transaccion ya creada.
   */
  @Column({ type: 'uuid' })
  idempotencyKey!: string;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @Field({ nullable: true })
  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date;
}
