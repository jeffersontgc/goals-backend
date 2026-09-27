import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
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

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'targetDate debe tener formato YYYY-MM-DD',
  })
  targetDate?: string;

  @Field(() => GoalCategory, { nullable: true })
  @IsOptional()
  @IsEnum(GoalCategory)
  category?: GoalCategory;
}
