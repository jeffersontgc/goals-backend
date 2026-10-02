import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { join } from 'path';
import depthLimit from 'graphql-depth-limit';

import { envValidationSchema } from './config/env.validation';
import { buildTypeOrmOptions } from './config/typeorm.config';
import { GqlThrottlerGuard } from './common/guards/gql-throttler.guard';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { QueryFailedFilter } from './common/filters/query-failed.filter';
import { PUBLIC_ERROR_EXTENSIONS } from './common/errors/coded-error';
import { HealthResolver } from './health.resolver';
import { CoreModule } from './core/core.module';
import { GoalsModule } from './goals/goals.module';
import { FinanceModule } from './finance/finance.module';
import { MoneyFlowModule } from './money-flow/money-flow.module';
import { AccountModule } from './account/account.module';
import { PushNotificationsModule } from './push-notifications/push-notifications.module';
import { AchievementsModule } from './achievements/achievements.module';
import { UserAchievementsModule } from './user-achievements/user-achievements.module';
import { RemindersModule } from './reminders/reminders.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: true },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildTypeOrmOptions,
    }),
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
        sortSchema: true,
        playground: config.get<boolean>('GRAPHQL_PLAYGROUND') === true,
        introspection: config.get<boolean>('GRAPHQL_INTROSPECTION') === true,
        context: ({ req, res }: { req: unknown; res: unknown }) => ({
          req,
          res,
        }),
        validationRules: [depthLimit(7)],
        // Solo salen las extensiones de la lista blanca (code y los datos de
        // dominio como `available`); stacktrace y detalles internos no.
        formatError: (err) => ({
          message: err.message,
          extensions: Object.fromEntries(
            PUBLIC_ERROR_EXTENSIONS.filter(
              (key) => err.extensions?.[key] !== undefined,
            ).map((key) => [key, err.extensions?.[key]]),
          ),
        }),
      }),
    }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get('THROTTLE_TTL')) * 1000,
          limit: Number(config.get('THROTTLE_LIMIT')),
        },
      ],
    }),
    CoreModule,
    GoalsModule,
    FinanceModule,
    MoneyFlowModule,
    AccountModule,
    PushNotificationsModule,
    AchievementsModule,
    UserAchievementsModule,
    RemindersModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: GqlThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_FILTER, useClass: QueryFailedFilter },
    HealthResolver,
  ],
})
export class AppModule {}
