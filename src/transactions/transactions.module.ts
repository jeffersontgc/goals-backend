import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Goal } from "@/goals/entities/goal.entity";

import { Transaction } from "./entities/transaction.entity";
import { TransactionsResolver } from "./transactions.resolver";
import { TransactionsService } from "./transactions.service";

@Module({
  imports: [TypeOrmModule.forFeature([Transaction, Goal])],
  providers: [TransactionsResolver, TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
