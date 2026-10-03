import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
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

import { ExpenseCategory } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

@Entity('fixed_expenses')
@Index('idx_fe_user_category', ['userId', 'category'])
@Index('idx_fe_user_dueDay', ['userId', 'dueDay'])
@Index('idx_fe_user_notify', ['userId', 'notifyEnabled'])
@Index('idx_fe_user_activeFrom', ['userId', 'activeFrom'])
@Index('idx_fe_user_activeTo', ['userId', 'activeTo'])
// Idempotencia de la creacion. Parcial: las filas sin llave no compiten. Incluye
// las borradas a proposito: un reintento tardio no debe revivir lo borrado.
@Index('uq_fe_user_idempotencyKey', ['userId', 'idempotencyKey'], {
  unique: true,
  where: `"idempotencyKey" IS NOT NULL`,
})
@ObjectType()
export class FixedExpense {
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

  @Field()
  @Column({ type: 'text' })
  name!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Field(() => Int, { nullable: true })
  @Column({ type: 'int', nullable: true })
  dueDay?: number;

  @Field(() => ExpenseCategory)
  @Column({ type: 'text' })
  category!: ExpenseCategory;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Field()
  @Column({ type: 'boolean', default: false })
  notifyEnabled!: boolean;

  /** Primer dia del mes desde el que aplica. YYYY-MM-DD. */
  @Field(() => String)
  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  activeFrom!: string;

  /** Ultimo dia del mes en que aplica. null = sigue vigente. YYYY-MM-DD. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'date', nullable: true })
  activeTo: string | null = null;

  /**
   * Llave de idempotencia que genera el app por intento de envio. Nula en las
   * filas anteriores y en apps que aun no la mandan. No se expone: solo sirve
   * para que un reintento de la creacion devuelva la fila ya creada.
   */
  @Column({ type: 'uuid', nullable: true })
  idempotencyKey: string | null = null;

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
