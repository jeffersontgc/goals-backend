import { Field, ID, ObjectType } from "@nestjs/graphql";
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

import { PushPlatform } from "@/common/enums";
import { User } from "@/users/entities/user.entity";

@Entity("push_tokens")
@Index("uq_push_tokens_token", ["token"], { unique: true })
@Index("idx_push_tokens_user", ["userId"])
@ObjectType()
export class PushToken {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user!: User;

  @Field()
  @Column({ type: "text", unique: true })
  token!: string;

  @Field(() => PushPlatform)
  @Column({ type: "text" })
  platform!: PushPlatform;

  @Field(() => String, { nullable: true })
  @Column({ type: "text", nullable: true })
  deviceName?: string | null;

  @Field()
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  lastSeenAt!: Date;
}
