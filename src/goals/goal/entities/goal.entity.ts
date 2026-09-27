import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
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
} from 'typeorm';

import { GoalCategory, GoalStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

@Entity('goals')
@Index('idx_goals_user_status', ['userId', 'status'])
@Index('idx_goals_user_createdAt', ['userId', 'createdAt'])
@Index('idx_goals_user_category', ['userId', 'category'])
@Index('idx_goals_user_targetDate', ['userId', 'targetDate'])
@Index('idx_goals_user_completedAt', ['userId', 'completedAt'])
@ObjectType()
export class Goal {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Field()
  @Column({ type: 'text' })
  name!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  targetAmount!: string;

  @Field(() => Float)
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  currentAmount!: string;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  imageUrl?: string;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  productLink?: string;

  @Field(() => GoalStatus)
  @Column({ type: 'text', default: GoalStatus.PENDING })
  status!: GoalStatus;

  /**
   * Fecha objetivo, YYYY-MM-DD. Es un dia del calendario, NO un instante: por eso
   * se expone como String y nunca se convierte a Date. Tratarla como instante la
   * fija a medianoche UTC y, al escribirla en una columna `date` desde una zona
   * detras de UTC, retrocede un dia. Misma convencion que activeFrom/activeTo.
   */
  @Field(() => String, { nullable: true })
  @Column({ type: 'date', nullable: true })
  targetDate?: string;

  @Field(() => GoalCategory, { nullable: true })
  @Column({ type: 'text', nullable: true })
  category?: GoalCategory;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  completedAt: Date | null = null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @Field({ nullable: true })
  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date;
}
