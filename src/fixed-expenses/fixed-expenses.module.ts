import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { FixedExpense } from "./entities/fixed-expense.entity";
import { FixedExpensesResolver } from "./fixed-expenses.resolver";
import { FixedExpensesService } from "./fixed-expenses.service";

@Module({
  imports: [TypeOrmModule.forFeature([FixedExpense])],
  providers: [FixedExpensesResolver, FixedExpensesService],
  exports: [FixedExpensesService, TypeOrmModule],
})
export class FixedExpensesModule {}
