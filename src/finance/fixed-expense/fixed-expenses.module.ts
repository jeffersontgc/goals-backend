import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FixedExpense } from './entities/fixed-expense.entity';
import { FixedExpenseRepository } from './fixed-expense.repository';
import { FixedExpensesResolver } from './fixed-expenses.resolver';
import { FixedExpensesService } from './fixed-expenses.service';

@Module({
  imports: [TypeOrmModule.forFeature([FixedExpense])],
  providers: [
    FixedExpensesResolver,
    FixedExpensesService,
    FixedExpenseRepository,
  ],
  exports: [FixedExpensesService, FixedExpenseRepository, TypeOrmModule],
})
export class FixedExpensesModule {}
