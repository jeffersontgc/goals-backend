import { Field, ID, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { AppLanguage, AppMode, CardStyle, ThemeMode } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

@Entity('users_config')
@ObjectType()
export class UsersConfig {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int', unique: true })
  userId!: number;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Field(() => ThemeMode)
  @Column({ type: 'text', default: ThemeMode.LIGHT })
  themeMode!: ThemeMode;

  @Field()
  @Column({ type: 'text', default: '#143d2c' })
  accentColor!: string;

  @Field()
  @Column({ type: 'text', default: '#143d2c' })
  sidebarColor!: string;

  @Field()
  @Column({ type: 'text', default: '#143d2c' })
  buttonColor!: string;

  @Field()
  @Column({ type: 'text', default: '#f8fafc' })
  backgroundColor!: string;

  @Field(() => CardStyle)
  @Column({ type: 'text', default: CardStyle.MODERN })
  cardStyle!: CardStyle;

  @Field(() => AppLanguage)
  @Column({ type: 'text', default: AppLanguage.ES })
  language!: AppLanguage;

  @Field(() => AppMode)
  @Column({ type: 'text', default: AppMode.GOALS })
  appMode!: AppMode;

  @Field()
  @Column({ type: 'boolean', default: false })
  isBiometricEnabled!: boolean;

  @Field()
  @Column({ type: 'boolean', default: false })
  remindersEnabled!: boolean;

  @Field()
  @Column({ type: 'time', default: '20:00:00' })
  reminderTime!: string;

  @Field()
  @Column({ type: 'boolean', default: false })
  hasSeenOnboarding!: boolean;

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
