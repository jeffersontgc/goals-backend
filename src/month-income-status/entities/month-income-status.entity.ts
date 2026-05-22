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

import { IncomeMonthStatus } from "@/common/enums";
import { Income } from "@/incomes/entities/income.entity";

@Entity("month_income_status")
@Unique("uq_mis_income_month", ["incomeId", "monthKey"])
@Index("idx_mis_user_month", ["userId", "monthKey"])
@Index("idx_mis_user_month_status", ["userId", "monthKey", "status"])
@ObjectType()
export class MonthIncomeStatusEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @Column({ type: "int" })
  incomeId!: number;

  @ManyToOne(() => Income, { onDelete: "CASCADE" })
  @JoinColumn({ name: "incomeId" })
  income!: Income;

  @Field(() => ID)
  incomeUuid!: string;

  @Field()
  @Column({ type: "char", length: 7 })
  monthKey!: string;

  @Field(() => IncomeMonthStatus)
  @Column({ type: "text", default: IncomeMonthStatus.PENDING })
  status!: IncomeMonthStatus;

  @Field(() => Date, { nullable: true })
  @Column({ type: "timestamptz", nullable: true })
  receivedAt: Date | null = null;

  @Field()
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}
