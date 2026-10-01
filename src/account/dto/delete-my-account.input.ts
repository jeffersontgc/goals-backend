import { Field, InputType } from '@nestjs/graphql';
import { IsOptional, IsString, MaxLength } from 'class-validator';

const MAX_PASSWORD_LENGTH = 128;
const MAX_CONFIRMATION_LENGTH = 32;

@InputType()
export class DeleteMyAccountInput {
  /** Obligatoria si la cuenta tiene contrasena (hasPassword); las sociales no la mandan. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH)
  password?: string;

  /** Debe ser ELIMINAR (sin importar mayusculas ni espacios alrededor). */
  @Field()
  @IsString()
  @MaxLength(MAX_CONFIRMATION_LENGTH)
  confirmation!: string;
}
