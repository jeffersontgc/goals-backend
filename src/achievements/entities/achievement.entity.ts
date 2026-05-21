import { Field, ID, ObjectType } from '@nestjs/graphql';
import GraphQLJSON from 'graphql-type-json';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('achievements')
@Index('uq_ach_code', ['code'], { unique: true })
@Index('idx_ach_isActive', ['isActive'])
@ObjectType()
export class Achievement {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: 'uuid', unique: true })
  uuid!: string;

  @Field()
  @Column({ type: 'text', unique: true })
  code!: string;

  @Field()
  @Column({ type: 'text' })
  name!: string;

  @Field()
  @Column({ type: 'text' })
  description!: string;

  @Field()
  @Column({ type: 'text' })
  iconKey!: string;

  @Field(() => GraphQLJSON)
  @Column({ type: 'jsonb' })
  criteria!: Record<string, unknown>;

  @Field()
  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
