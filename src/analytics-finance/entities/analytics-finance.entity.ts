import { Field, Float, ID, ObjectType } from "@nestjs/graphql";
import GraphQLJSON from "graphql-type-json";
import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";

@Entity("analytics_finance")
@Unique("uq_af_user_yearMonth", ["userId", "yearMonth"])
@Index("idx_af_user_yearMonth_desc", ["userId", "yearMonth"])
@ObjectType()
export class AnalyticsFinance {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @Field()
  @Column({ type: "char", length: 7 })
  yearMonth!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalExpensesPlanned!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalExpensesPaid!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalExpensesSkipped!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalIncomesPlanned!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalIncomesReceived!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  netCashFlow!: string;

  @Field(() => GraphQLJSON)
  @Column({ type: "jsonb", default: () => "'{}'::jsonb" })
  expensesByCategory!: Record<string, number>;

  @Field(() => GraphQLJSON)
  @Column({ type: "jsonb", default: () => "'{}'::jsonb" })
  incomesByCategory!: Record<string, number>;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}
