import { Field, HideField, ID, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Currency } from '@/common/enums';

@Entity('users')
@Index('uq_users_email_active', ['email'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
@ObjectType()
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Field()
  @Column({ type: 'citext' })
  email!: string;

  @HideField()
  @Column({ type: 'text' })
  passwordHash!: string;

  /**
   * false en las cuentas creadas por login social: su contrasena es aleatoria y
   * nadie la conoce, asi que `changePassword` no pide la actual para crearla.
   */
  @Field()
  @Column({ type: 'boolean', default: true })
  hasPassword!: boolean;

  @Field()
  @Column({ type: 'text' })
  firstName!: string;

  @Field()
  @Column({ type: 'text', default: '' })
  lastName!: string;

  @Field(() => Currency)
  @Column({ type: 'text', default: Currency.USD })
  currency!: Currency;

  @Field({ nullable: true })
  @Column({ type: 'text', nullable: true })
  avatarUrl?: string;

  @Field()
  @Column({ type: 'text', default: 'UTC' })
  timezone!: string;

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
