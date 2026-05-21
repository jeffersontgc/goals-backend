import { Field, ID, ObjectType } from "@nestjs/graphql";
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";

import { Achievement } from "@/achievements/entities/achievement.entity";

@Entity("user_achievements")
@Index("uq_ua_user_ach", ["userId", "achievementId"], { unique: true })
@Index("idx_ua_user_unlockedAt", ["userId", "unlockedAt"])
@ObjectType()
export class UserAchievement {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @Column({ type: "int" })
  achievementId!: number;

  @Field(() => Achievement)
  @ManyToOne(() => Achievement, { onDelete: "CASCADE", eager: true })
  @JoinColumn({ name: "achievementId" })
  achievement!: Achievement;

  @Field()
  @CreateDateColumn({ type: "timestamptz", name: "unlockedAt" })
  unlockedAt!: Date;
}
