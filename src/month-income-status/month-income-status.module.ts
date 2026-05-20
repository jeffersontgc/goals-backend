import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Income } from "@/incomes/entities/income.entity";

import { MonthIncomeStatusEntity } from "./entities/month-income-status.entity";
import { MonthIncomeStatusResolver } from "./month-income-status.resolver";
import { MonthIncomeStatusService } from "./month-income-status.service";

@Module({
  imports: [TypeOrmModule.forFeature([MonthIncomeStatusEntity, Income])],
  providers: [MonthIncomeStatusResolver, MonthIncomeStatusService],
  exports: [MonthIncomeStatusService],
})
export class MonthIncomeStatusModule {}
