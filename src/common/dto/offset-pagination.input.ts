import { Field, InputType, Int } from "@nestjs/graphql";
import { IsInt, Max, Min } from "class-validator";

@InputType()
export class OffsetPaginationInput {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  page: number = 1;

  @Field(() => Int, { defaultValue: 20 })
  @IsInt()
  @Min(1)
  @Max(100)
  take: number = 20;
}
