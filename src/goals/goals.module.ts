import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { Goal } from "./entities/goal.entity";
import { GoalsResolver } from "./goals.resolver";
import { GoalsService } from "./goals.service";

@Module({
  imports: [TypeOrmModule.forFeature([Goal])],
  providers: [GoalsResolver, GoalsService],
  exports: [GoalsService, TypeOrmModule],
})
export class GoalsModule {}
