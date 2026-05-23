import { Field, InputType } from "@nestjs/graphql";
import { IsNotEmpty, IsString } from "class-validator";

@InputType()
export class LoginWithGoogleInput {
  @Field()
  @IsString()
  @IsNotEmpty()
  idToken!: string;
}
