import { Field, ID, ObjectType } from "@nestjs/graphql";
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
} from "typeorm";

import { ExpenseMonthStatus } from "@/common/enums";
import { FixedExpense } from "@/fixed-expenses/entities/fixed-expense.entity";

@Entity("month_expense_status")
@Unique("uq_mes_expense_month", ["expenseId", "monthKey"])
@Index("idx_mes_user_month", ["userId", "monthKey"])
@Index("idx_mes_user_month_status", ["userId", "monthKey", "status"])
@ObjectType()
export class MonthExpenseStatusEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @Column({ type: "int" })
  expenseId!: number;

  @ManyToOne(() => FixedExpense, { onDelete: "CASCADE" })
  @JoinColumn({ name: "expenseId" })
  expense!: FixedExpense;

  @Field(() => ID)
  expenseUuid!: string;

  @Field()
  @Column({ type: "char", length: 7 })
  monthKey!: string;

  @Field(() => ExpenseMonthStatus)
  @Column({ type: "text", default: ExpenseMonthStatus.PENDING })
  status!: ExpenseMonthStatus;

  @Field(() => Date, { nullable: true })
  @Column({ type: "timestamptz", nullable: true })
  paidAt: Date | null = null;

  @Field()
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}
