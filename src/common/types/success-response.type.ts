import { Field, ID, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class SuccessResponse {
  @Field(() => String)
  status!: string;

  @Field(() => String, { nullable: true })
  message?: string;

  @Field(() => ID, { nullable: true })
  uuid?: string;
}
