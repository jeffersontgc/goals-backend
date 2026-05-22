import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { CreateFixedExpenseInput } from "./dto/create-fixed-expense.input";
import { UpdateFixedExpenseInput } from "./dto/update-fixed-expense.input";
import { FixedExpense } from "./entities/fixed-expense.entity";
import { FixedExpensesService } from "./fixed-expenses.service";

@Resolver(() => FixedExpense)
export class FixedExpensesResolver {
  constructor(private readonly svc: FixedExpensesService) {}

  @Query(() => [FixedExpense], { name: "fixedExpenses" })
  list(@CurrentUser() user: User): Promise<FixedExpense[]> {
    return this.svc.list(user);
  }

  @Mutation(() => FixedExpense)
  createFixedExpense(@CurrentUser() user: User, @Args("input") input: CreateFixedExpenseInput): Promise<FixedExpense> {
    return this.svc.create(user, input);
  }

  @Mutation(() => FixedExpense)
  updateFixedExpense(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
    @Args("input") input: UpdateFixedExpenseInput,
  ): Promise<FixedExpense> {
    return this.svc.update(user, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  deleteFixedExpense(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.svc.remove(user, uuid);
  }
}
