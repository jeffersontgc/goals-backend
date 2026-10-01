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

  /**
   * Se acepta para no romper apps ya publicadas, pero se ignora: nada lo usaba
   * y en Android es el nombre que puso el usuario (minimizacion de datos).
   */
  @Field(() => String, {
    nullable: true,
    deprecationReason:
      'Ignorado: el backend ya no guarda el nombre del dispositivo',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;
}
