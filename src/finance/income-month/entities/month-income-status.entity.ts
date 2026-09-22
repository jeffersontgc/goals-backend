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

import { IncomeMonthStatus } from '@/common/enums';
import { Income } from '@/finance/income/entities/income.entity';

@Entity('month_income_status')
@Unique('uq_mis_income_month', ['incomeId', 'monthKey'])
@Index('idx_mis_user_month', ['userId', 'monthKey'])
@Index('idx_mis_user_month_status', ['userId', 'monthKey', 'status'])
export class MonthIncomeStatusEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'int' })
  incomeId!: number;

  @ManyToOne(() => Income, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'incomeId' })
  income!: Income;

  @Column({ type: 'char', length: 7 })
  monthKey!: string;

  @Column({ type: 'text', default: IncomeMonthStatus.PENDING })
  status!: IncomeMonthStatus;

  /** Monto vigente en el instante en que se fijo el estado. */
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  amount!: string;

  @Column({ type: 'timestamptz', nullable: true })
  receivedAt: Date | null = null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
