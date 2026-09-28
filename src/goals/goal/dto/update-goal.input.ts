import { InputType, OmitType, PartialType } from '@nestjs/graphql';

import { CreateGoalInput } from './create-goal.input';

/**
 * Sin priorSavings: el ahorro previo mueve dinero de la meta y solo entra al
 * crearla o con addPriorSavings.
 */
@InputType()
export class UpdateGoalInput extends PartialType(
  OmitType(CreateGoalInput, ['priorSavings'] as const),
) {}
