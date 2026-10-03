import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Min,
} from 'class-validator';

import { GoalCategory } from '@/common/enums';

@InputType()
export class CreateGoalInput {
  @Field()
  @IsString()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  targetAmount!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsUrl()
  imageUrl?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsUrl()
  productLink?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
    message: 'targetDate debe tener formato YYYY-MM-DD',
  })
  targetDate?: string;

  @Field(() => GoalCategory, { nullable: true })
  @IsOptional()
  @IsEnum(GoalCategory)
  category?: GoalCategory;

  /**
   * Lo que el usuario ya tenia guardado para esta meta. Entra a la meta como
   * PRIOR_SAVINGS en la MISMA transaccion que la crea, sin restar del balance.
   */
  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  priorSavings?: number | null;

  /**
   * UUID que genera el app por intento de envio y reutiliza en los reintentos
   * de ese mismo intento. Dos envios con la misma llave crean UNA sola fila.
   * Opcional: las versiones del app que no la mandan crean como siempre.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsUUID()
  idempotencyKey?: string;
}
