import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { User } from "@/users/entities/user.entity";

import { AddTransactionInput } from "./dto/create-transaction.input";
import { Transaction } from "./entities/transaction.entity";
import { TransactionsService } from "./transactions.service";

@Resolver(() => Transaction)
export class TransactionsResolver {
  constructor(private readonly tx: TransactionsService) {}

  @Query(() => [Transaction], { name: "transactions" })
  list(
    @CurrentUser() user: User,
    @Args("goalUuid", { type: () => ID, nullable: true }) goalUuid?: string,
  ): Promise<Transaction[]> {
    return this.tx.list(user, goalUuid ?? undefined);
  }

  @Mutation(() => Transaction)
  addTransaction(@CurrentUser() user: User, @Args("input") input: AddTransactionInput): Promise<Transaction> {
    return this.tx.add(user, input);
  }

  @Mutation(() => Boolean)
  deleteTransaction(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<boolean> {
    return this.tx.deleteOne(user, uuid);
  }
}
