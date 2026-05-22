import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { CreateIncomeInput } from "./dto/create-income.input";
import { UpdateIncomeInput } from "./dto/update-income.input";
import { Income } from "./entities/income.entity";
import { IncomesService } from "./incomes.service";

@Resolver(() => Income)
export class IncomesResolver {
  constructor(private readonly svc: IncomesService) {}

  @Query(() => [Income], { name: "incomes" })
  list(@CurrentUser() user: User): Promise<Income[]> {
    return this.svc.list(user);
  }

  @Mutation(() => Income)
  createIncome(@CurrentUser() user: User, @Args("input") input: CreateIncomeInput): Promise<Income> {
    return this.svc.create(user, input);
  }

  @Mutation(() => Income)
  updateIncome(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
    @Args("input") input: UpdateIncomeInput,
  ): Promise<Income> {
    return this.svc.update(user, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  deleteIncome(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.svc.remove(user, uuid);
  }
}
