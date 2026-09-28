import { Field, Float, ID, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Min,
} from 'class-validator';

import { TransactionType } from '@/common/enums';

/** Los tipos que el modal de abono puede crear. */
export const GOAL_TRANSACTION_TYPES: readonly TransactionType[] = [
  TransactionType.DEPOSIT,
  TransactionType.WITHDRAWAL,
];

@InputType()
export class CreateGoalTransactionInput {
  @Field(() => ID)
  @IsUUID()
  goalUuid!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  /**
   * Solo DEPOSIT o WITHDRAWAL. El ahorro previo no entra por aqui: no pasa por
   * el balance y tiene su propia operacion (addPriorSavings).
   */
  @Field(() => TransactionType)
  @IsEnum(TransactionType)
  @IsIn(GOAL_TRANSACTION_TYPES, {
    message: 'type debe ser DEPOSIT o WITHDRAWAL',
  })
  type!: TransactionType;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  note?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsUrl()
  photoUrl?: string;

  /**
   * UUID v4 que genera el app por intento de envio y reutiliza en los
   * reintentos de ese mismo intento. Dos envios con la misma llave crean UNA
   * sola transaccion.
   */
  @Field()
  @IsUUID('4')
  idempotencyKey!: string;
}
