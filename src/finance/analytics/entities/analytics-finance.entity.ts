import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('analytics_finance')
@Unique('uq_af_user_yearMonth', ['userId', 'yearMonth'])
@Index('idx_af_user_yearMonth_desc', ['userId', 'yearMonth'])
@ObjectType()
export class AnalyticsFinance {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Field()
  @Column({ type: 'char', length: 7 })
  yearMonth!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalExpensesPlanned!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalExpensesPaid!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalExpensesSkipped!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalIncomesPlanned!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  totalIncomesReceived!: string;

  /**
   * Ingresos omitidos del mes. NO lleva @Column a proposito: `forMonth` ya lo
   * calcula al vuelo, igual que el resto de totales, que sobrescriben siempre lo
   * guardado. Anyadir la columna obligaria a una migracion para un valor que
   * nadie leeria de la base.
   */
  @Field(() => Float)
  totalIncomesSkipped!: string;

  /**
   * Ingresos y gastos PUNTUALES del mes (por su fecha). Sin @Column, igual que
   * totalIncomesSkipped: `forMonth` los calcula al vuelo desde
   * one_off_movements. No se suman a totalIncomesReceived / totalExpensesPaid,
   * que siguen siendo solo lo recurrente.
   */
  @Field(() => Float)
  oneOffIncomes!: string;

  @Field(() => Float)
  oneOffExpenses!: string;

  /** Recibido + ingresos puntuales - pagado - gastos puntuales. */
  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  netCashFlow!: string;

  /**
   * Mapa {categoria: importe} tal como se guarda. NO lleva @Field: se expone
   * como lista tipada desde el resolver, ver category-amount.type.ts.
   */
  @Column({ type: 'jsonb', default: {} })
  expensesByCategory!: Record<string, number>;

  @Column({ type: 'jsonb', default: {} })
  incomesByCategory!: Record<string, number>;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
