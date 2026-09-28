import { Field, InputType } from '@nestjs/graphql';
import { IsOptional, IsString, MinLength } from 'class-validator';

@InputType()
export class ChangePasswordInput {
  /**
   * Obligatoria si el usuario ya tiene contrasena (`hasPassword = true`). Se
   * ignora en las cuentas creadas por login social, que aun no tienen una.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @Field()
  @IsString()
  @MinLength(8)
  newPassword!: string;
}
