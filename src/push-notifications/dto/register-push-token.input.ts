import { Field, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { PushPlatform } from '@/common/enums';

@InputType()
export class RegisterPushTokenInput {
  @Field()
  @IsString()
  @Matches(/^Expo(nent)?PushToken\[.+\]$/, {
    message: 'token debe tener el formato ExponentPushToken[...]',
  })
  token!: string;

  @Field(() => PushPlatform)
  @IsEnum(PushPlatform)
  platform!: PushPlatform;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;
}
