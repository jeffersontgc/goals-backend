import { InputType, OmitType, PartialType } from '@nestjs/graphql';

import { CreateGoalInput } from './create-goal.input';

/**
 * Sin priorSavings: el ahorro previo mueve dinero de la meta y solo entra al
 * crearla o con addPriorSavings. Sin idempotencyKey: es solo de la creacion.
 */
@InputType()
export class UpdateGoalInput extends PartialType(
  OmitType(CreateGoalInput, ['priorSavings', 'idempotencyKey'] as const),
) {}
