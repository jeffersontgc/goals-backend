import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { GraphQLModule } from "@nestjs/graphql";
import { ApolloDriver, ApolloDriverConfig } from "@nestjs/apollo";
import { EventEmitterModule } from "@nestjs/event-emitter";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerModule } from "@nestjs/throttler";
import { APP_GUARD } from "@nestjs/core";
import { join } from "path";
import depthLimit = require("graphql-depth-limit");

import { envValidationSchema } from "./config/env.validation";
import { buildTypeOrmOptions } from "./config/typeorm.config";
import { GqlThrottlerGuard } from "./common/guards/gql-throttler.guard";
import { HealthResolver } from "./health.resolver";
import { UsersModule } from './users/users.module';
import { UsersConfigModule } from './users-config/users-config.module';
import { AuthModule } from './auth/auth.module';
import { GoalsModule } from './goals/goals.module';
import { TransactionsModule } from './transactions/transactions.module';
import { FixedExpensesModule } from './fixed-expenses/fixed-expenses.module';
import { IncomesModule } from './incomes/incomes.module';
import { MonthExpenseStatusModule } from './month-expense-status/month-expense-status.module';
import { MonthIncomeStatusModule } from './month-income-status/month-income-status.module';
import { HistoryGoalsModule } from './history-goals/history-goals.module';
import { HistoryFinanceModule } from './history-finance/history-finance.module';
import { AnalyticsGoalsModule } from './analytics-goals/analytics-goals.module';
import { AnalyticsFinanceModule } from './analytics-finance/analytics-finance.module';
import { AchievementsModule } from './achievements/achievements.module';
import { UserAchievementsModule } from './user-achievements/user-achievements.module';
import { PushNotificationsModule } from './push-notifications/push-notifications.module';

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
        autoSchemaFile: join(process.cwd(), "src/schema.gql"),
        sortSchema: true,
        playground: config.get<boolean>("GRAPHQL_PLAYGROUND") === true,
        introspection: config.get<boolean>("GRAPHQL_INTROSPECTION") === true,
        context: ({ req, res }: { req: unknown; res: unknown }) => ({ req, res }),
        validationRules: [depthLimit(7)],
        formatError: (err) => ({
          message: err.message,
          extensions: { code: err.extensions?.code },
        }),
      }),
    }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: Number(config.get("THROTTLE_TTL")) * 1000,
            limit: Number(config.get("THROTTLE_LIMIT")),
          },
        ],
        skipIf: () => process.env.NODE_ENV === "test",
      }),
    }),
    UsersModule,
    UsersConfigModule,
    AuthModule,
    GoalsModule,
    TransactionsModule,
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryGoalsModule,
    HistoryFinanceModule,
    AnalyticsGoalsModule,
    AnalyticsFinanceModule,
    AchievementsModule,
    UserAchievementsModule,
    PushNotificationsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: GqlThrottlerGuard },
    HealthResolver,
  ],
})
export class AppModule {}
