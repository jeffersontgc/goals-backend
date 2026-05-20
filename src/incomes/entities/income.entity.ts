import { Field, Float, ID, Int, ObjectType } from "@nestjs/graphql";
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

import { IncomeCategory } from "@/common/enums";
import { User } from "@/users/entities/user.entity";

@Entity("incomes")
@Index("idx_inc_user_category", ["userId", "category"])
@Index("idx_inc_user_receiveDay", ["userId", "receiveDay"])
@Index("idx_inc_user_notify", ["userId", "notifyEnabled"])
@ObjectType()
export class Income {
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
  @Column({ type: "text" })
  name!: string;

  @Field(() => Float)
  @Column({ type: "numeric", precision: 14, scale: 2 })
  amount!: string;

  @Field(() => Int, { nullable: true })
  @Column({ type: "int", nullable: true })
  receiveDay?: number;

  @Field(() => IncomeCategory)
  @Column({ type: "text" })
  category!: IncomeCategory;

  @Field({ nullable: true })
  @Column({ type: "text", nullable: true })
  notes?: string;

  @Field()
  @Column({ type: "boolean", default: false })
  notifyEnabled!: boolean;

  @Field()
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;

  @Field({ nullable: true })
  @DeleteDateColumn({ type: "timestamptz", nullable: true })
  deletedAt?: Date;
}
