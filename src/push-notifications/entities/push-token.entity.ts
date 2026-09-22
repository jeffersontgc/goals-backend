import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

@Entity('push_tokens')
@Index('idx_push_tokens_user', ['userId'])
export class PushToken {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  /** Token de Expo: ExponentPushToken[...] */
  @Column({ type: 'text', unique: true })
  token!: string;

  @Column({ type: 'text' })
  platform!: string;

  @Column({ type: 'text', nullable: true })
  deviceName?: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  lastSeenAt!: Date;
}
