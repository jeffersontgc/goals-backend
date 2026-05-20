import { Field, Float, InputType, Int } from "@nestjs/graphql";
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, Min } from "class-validator";

import { IncomeCategory } from "@/common/enums";

@InputType()
export class CreateIncomeInput {
  @Field()
  @IsString()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  receiveDay?: number;

  @Field(() => IncomeCategory)
  @IsEnum(IncomeCategory)
  category!: IncomeCategory;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;

  @Field({ defaultValue: false })
  @IsBoolean()
  notifyEnabled: boolean = false;
}
