import { Module } from '@nestjs/common';

import { FinanceModule } from '@/finance/finance.module';
import { GoalsModule } from '@/goals/goals.module';

import { AvailableBalanceService } from './available-balance.service';
import { MoneyFlowRepository } from './money-flow.repository';
import { MoneyFlowResolver } from './money-flow.resolver';
import { MoneyFlowService } from './money-flow.service';

/**
 * Orquestador entre Finanzas y Metas. Importa los exports de ambos dominios;
 * ninguno de los dos lo importa a el ni se importan entre si. Exporta el lock
 * por usuario para que el borrado de cuenta (src/account) se serialice con los
 * movimientos de dinero.
 */
@Module({
  imports: [FinanceModule, GoalsModule],
  providers: [
    MoneyFlowResolver,
    MoneyFlowService,
    AvailableBalanceService,
    MoneyFlowRepository,
  ],
  exports: [MoneyFlowRepository],
})
export class MoneyFlowModule {}
