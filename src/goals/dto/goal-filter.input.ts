import { Field, InputType } from "@nestjs/graphql";
import { IsEnum, IsOptional } from "class-validator";

import { GoalCategory, GoalStatus } from "@/common/enums";

@InputType()
export class GoalFilter {
  @Field(() => GoalStatus, { nullable: true })
  @IsOptional()
  @IsEnum(GoalStatus)
  status?: GoalStatus;

  @Field(() => GoalCategory, { nullable: true })
  @IsOptional()
  @IsEnum(GoalCategory)
  category?: GoalCategory;
}
