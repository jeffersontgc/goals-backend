import { Field, Float, ID, InputType } from '@nestjs/graphql';
import { IsNumber, IsUUID, Min } from 'class-validator';

/** Ahorro previo de una meta ya creada. Uno vigente por meta. */
@InputType()
export class AddPriorSavingsInput {
  @Field(() => ID)
  @IsUUID()
  goalUuid!: string;

  @Field(() => Float)
  @IsNumber()
  @Min(0.01)
  amount!: number;

  /** UUID v4 por intento de envio, igual que en createGoalTransaction. */
  @Field()
  @IsUUID('4')
  idempotencyKey!: string;
}
