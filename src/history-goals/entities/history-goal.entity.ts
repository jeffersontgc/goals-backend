import { Field, Float, ID, ObjectType } from "@nestjs/graphql";
import GraphQLJSON from "graphql-type-json";
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from "typeorm";

import { HistoryGoalsAction } from "@/common/enums";

@Entity("history_goals")
@Index("idx_hg_user_occurredAt", ["userId", "occurredAt"])
@Index("idx_hg_user_action_occurredAt", ["userId", "action", "occurredAt"])
@Index("idx_hg_user_goal_occurredAt", ["userId", "goalId", "occurredAt"])
@ObjectType()
export class HistoryGoalsEntry {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @Field()
  @CreateDateColumn({ type: "timestamptz", name: "occurredAt" })
  occurredAt!: Date;

  @Field(() => HistoryGoalsAction)
  @Column({ type: "text" })
  action!: HistoryGoalsAction;

  @Field(() => ID, { nullable: true })
  @Column({ type: "int", nullable: true })
  goalId?: number | null;

  @Field(() => String, { nullable: true })
  @Column({ type: "text", nullable: true })
  goalName?: string | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: "numeric", precision: 14, scale: 2, nullable: true })
  amount?: string | null;

  @Field(() => ID, { nullable: true })
  @Column({ type: "int", nullable: true })
  transactionId?: number | null;

  @Field(() => GraphQLJSON, { nullable: true })
  @Column({ type: "jsonb", nullable: true })
  metadata?: Record<string, unknown> | null;
}
