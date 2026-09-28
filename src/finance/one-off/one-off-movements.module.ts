import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OneOffMovement } from './entities/one-off-movement.entity';
import { OneOffMovementRepository } from './one-off-movement.repository';
import { OneOffMovementsResolver } from './one-off-movements.resolver';
import { OneOffMovementsService } from './one-off-movements.service';

@Module({
  imports: [TypeOrmModule.forFeature([OneOffMovement])],
  providers: [
    OneOffMovementsResolver,
    OneOffMovementsService,
    OneOffMovementRepository,
  ],
  exports: [OneOffMovementsService, OneOffMovementRepository],
})
export class OneOffMovementsModule {}
