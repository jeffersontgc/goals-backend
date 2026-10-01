import { Field, InputType } from '@nestjs/graphql';
import { IsEnum, IsString, Matches, MaxLength } from 'class-validator';

import {
  LEGAL_VERSION_MAX_LENGTH,
  LEGAL_VERSION_PATTERN,
} from '../legal.constants';
import { LegalPlatform } from '../enums/legal.enums';

@InputType()
export class AcceptLegalInput {
  @Field()
  @IsString()
  @MaxLength(LEGAL_VERSION_MAX_LENGTH)
  @Matches(LEGAL_VERSION_PATTERN)
  termsVersion!: string;

  @Field()
  @IsString()
  @MaxLength(LEGAL_VERSION_MAX_LENGTH)
  @Matches(LEGAL_VERSION_PATTERN)
  privacyVersion!: string;

  @Field(() => LegalPlatform)
  @IsEnum(LegalPlatform)
  platform!: LegalPlatform;
}
