import { Field, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

import { AppLanguage, AppMode, CardStyle, ThemeMode } from '@/common/enums';

@InputType()
export class UpdateUsersConfigInput {
  @Field(() => ThemeMode, { nullable: true })
  @IsOptional()
  @IsEnum(ThemeMode)
  themeMode?: ThemeMode;

  @Field({ nullable: true })
  @IsOptional()
  @IsHexColor()
  accentColor?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsHexColor()
  sidebarColor?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsHexColor()
  buttonColor?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsHexColor()
  backgroundColor?: string;

  @Field(() => CardStyle, { nullable: true })
  @IsOptional()
  @IsEnum(CardStyle)
  cardStyle?: CardStyle;

  @Field(() => AppLanguage, { nullable: true })
  @IsOptional()
  @IsEnum(AppLanguage)
  language?: AppLanguage;

  @Field(() => AppMode, { nullable: true })
  @IsOptional()
  @IsEnum(AppMode)
  appMode?: AppMode;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  isBiometricEnabled?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  remindersEnabled?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/, {
    message: 'reminderTime must be HH:mm or HH:mm:ss',
  })
  reminderTime?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  hasSeenOnboarding?: boolean;
}
