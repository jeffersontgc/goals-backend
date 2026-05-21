import { Field, Float, ID, Int, ObjectType } from "@nestjs/graphql";
import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";

@Entity("analytics_goals")
@Unique("uq_ag_user_yearMonth", ["userId", "yearMonth"])
@Index("idx_ag_user_yearMonth_desc", ["userId", "yearMonth"])
@ObjectType()
export class AnalyticsGoals {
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
  totalDeposits!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  totalWithdrawals!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  netSavings!: string;

  @Field(() => Int)
  @Column({ type: "int", default: 0 })
  goalsCreated!: number;

  @Field(() => Int)
  @Column({ type: "int", default: 0 })
  goalsCompleted!: number;

  @Field(() => Int)
  @Column({ type: "int", default: 0 })
  activeGoals!: number;

  @Field(() => String, { nullable: true })
  @Column({ type: "text", nullable: true })
  topCategory?: string | null;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;
}
