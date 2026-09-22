import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { ExpenseMonthStatus } from '@/common/enums';
import { FixedExpense } from '@/finance/fixed-expense/entities/fixed-expense.entity';

@Entity('month_expense_status')
@Unique('uq_mes_expense_month', ['expenseId', 'monthKey'])
@Index('idx_mes_user_month', ['userId', 'monthKey'])
@Index('idx_mes_user_month_status', ['userId', 'monthKey', 'status'])
export class MonthExpenseStatusEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'int' })
  expenseId!: number;

  @ManyToOne(() => FixedExpense, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'expenseId' })
  expense!: FixedExpense;

  @Column({ type: 'char', length: 7 })
  monthKey!: string;

  @Column({ type: 'text', default: ExpenseMonthStatus.PENDING })
  status!: ExpenseMonthStatus;

  /** Monto vigente en el instante en que se fijo el estado. */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  amount!: string;

  @Column({ type: 'timestamptz', nullable: true })
  paidAt: Date | null = null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
