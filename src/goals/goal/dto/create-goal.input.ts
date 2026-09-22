import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Min,
} from 'class-validator';

import { GoalCategory } from '@/common/enums';

@InputType()
export class CreateGoalInput {
  @Field()
  @IsString()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  targetAmount!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsUrl()
  imageUrl?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsUrl()
  productLink?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  targetDate?: string;

  @Field(() => GoalCategory, { nullable: true })
  @IsOptional()
  @IsEnum(GoalCategory)
  category?: GoalCategory;
}
