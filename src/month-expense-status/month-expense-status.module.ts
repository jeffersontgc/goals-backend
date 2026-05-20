import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { FixedExpense } from "@/fixed-expenses/entities/fixed-expense.entity";

import { MonthExpenseStatusEntity } from "./entities/month-expense-status.entity";
import { MonthExpenseStatusResolver } from "./month-expense-status.resolver";
import { MonthExpenseStatusService } from "./month-expense-status.service";

@Module({
  imports: [TypeOrmModule.forFeature([MonthExpenseStatusEntity, FixedExpense])],
  providers: [MonthExpenseStatusResolver, MonthExpenseStatusService],
  exports: [MonthExpenseStatusService],
})
export class MonthExpenseStatusModule {}
