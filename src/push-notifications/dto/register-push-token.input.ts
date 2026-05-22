import { Field, InputType } from "@nestjs/graphql";
import { IsEnum, IsOptional, IsString } from "class-validator";

import { PushPlatform } from "@/common/enums";

@InputType()
export class RegisterPushTokenInput {
  @Field()
  @IsString()
  token!: string;

  @Field(() => PushPlatform)
  @IsEnum(PushPlatform)
  platform!: PushPlatform;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  deviceName?: string;
}
