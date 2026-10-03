import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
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

import { OneOffMovementType } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

/**
 * Ingreso o gasto de una sola vez, con fecha exacta. No tiene estado por mes:
 * existir (no borrado) ya es haberlo recibido o pagado, y mueve el balance.
 */
@Entity('one_off_movements')
@Index('idx_oom_user_date', ['userId', 'date'])
@Check('chk_oom_amount_positive', '"amount" > 0')
@Check('chk_oom_type', `"type" IN ('income', 'expense')`)
// Idempotencia de la creacion. Parcial: las filas sin llave no compiten. Incluye
// las borradas a proposito: un reintento tardio no debe revivir lo borrado.
@Index('uq_oom_user_idempotencyKey', ['userId', 'idempotencyKey'], {
  unique: true,
  where: `"idempotencyKey" IS NOT NULL`,
})
@ObjectType()
export class OneOffMovement {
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

  @Field(() => OneOffMovementType)
  @Column({ type: 'text' })
  type!: OneOffMovementType;

  @Field()
  @Column({ type: 'text' })
  name!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  /**
   * Dia del calendario, YYYY-MM-DD, nunca futuro en la zona del usuario. Es un
   * dia, no un instante: se expone como String y no se convierte a Date.
   */
  @Field(() => String)
  @Column({ type: 'date' })
  date!: string;

  /**
   * Valor de ExpenseCategory o de IncomeCategory segun `type`. No se expone
   * tal cual: el resolver lo publica como expenseCategory / incomeCategory con
   * su enum.
   */
  @Column({ type: 'text' })
  category!: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  notes: string | null = null;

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
