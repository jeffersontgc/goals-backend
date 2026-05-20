import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Income } from "./entities/income.entity";
import { IncomesResolver } from "./incomes.resolver";
import { IncomesService } from "./incomes.service";

@Module({
  imports: [TypeOrmModule.forFeature([Income])],
  providers: [IncomesResolver, IncomesService],
  exports: [IncomesService, TypeOrmModule],
})
export class IncomesModule {}
