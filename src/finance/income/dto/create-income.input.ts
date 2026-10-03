import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { IncomeCategory } from '@/common/enums';

@InputType()
export class CreateIncomeInput {
  @Field()
  @IsString()
  name!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  receiveDay?: number;

  @Field(() => IncomeCategory)
  @IsEnum(IncomeCategory)
  category!: IncomeCategory;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;

  @Field({ defaultValue: false })
  @IsBoolean()
  notifyEnabled: boolean = false;

  /** Mes desde el que aplica el ingreso, YYYY-MM. Por defecto el mes actual. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'activeFromMonth debe tener formato YYYY-MM',
  })
  activeFromMonth?: string;

  /**
   * Ultimo mes en que aplica, YYYY-MM. Opcional: sin el, el ingreso se repite
   * indefinidamente. Sirve para lo que ya sabes que termina, como una cuota a
   * doce meses, sin tener que acordarte de darlo de baja despues.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'activeToMonth debe tener formato YYYY-MM',
  })
  activeToMonth?: string;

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
