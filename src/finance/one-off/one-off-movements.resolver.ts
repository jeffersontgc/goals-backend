import {
  Args,
  ID,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import {
  ExpenseCategory,
  IncomeCategory,
  OneOffMovementType,
} from '@/common/enums';
import { SuccessResponse } from '@/common/types/success-response.type';
import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { CreateOneOffMovementInput } from './dto/create-one-off-movement.input';
import { UpdateOneOffMovementInput } from './dto/update-one-off-movement.input';
import { OneOffMovement } from './entities/one-off-movement.entity';
import { OneOffMovementsService } from './one-off-movements.service';

@Resolver(() => OneOffMovement)
export class OneOffMovementsResolver {
  constructor(private readonly svc: OneOffMovementsService) {}

  /** Categoria si es un gasto; null si es un ingreso. */
  @ResolveField(() => ExpenseCategory, { nullable: true })
  expenseCategory(@Parent() movement: OneOffMovement): ExpenseCategory | null {
    return movement.type === OneOffMovementType.EXPENSE
      ? (movement.category as ExpenseCategory)
      : null;
  }

  /** Categoria si es un ingreso; null si es un gasto. */
  @ResolveField(() => IncomeCategory, { nullable: true })
  incomeCategory(@Parent() movement: OneOffMovement): IncomeCategory | null {
    return movement.type === OneOffMovementType.INCOME
      ? (movement.category as IncomeCategory)
      : null;
  }

  @Query(() => [OneOffMovement], { name: 'oneOffMovements' })
  list(
    @CurrentUser() user: User,
    @Args('monthKey') monthKey: string,
  ): Promise<OneOffMovement[]> {
    return this.svc.list(user, monthKey);
  }

  @Mutation(() => OneOffMovement)
  createOneOffMovement(
    @CurrentUser() user: User,
    @Args('input') input: CreateOneOffMovementInput,
  ): Promise<OneOffMovement> {
    return this.svc.create(user, input);
  }

  @Mutation(() => OneOffMovement)
  updateOneOffMovement(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
    @Args('input') input: UpdateOneOffMovementInput,
  ): Promise<OneOffMovement> {
    return this.svc.update(user, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  deleteOneOffMovement(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.svc.remove(user, uuid);
  }
}
