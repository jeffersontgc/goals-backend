import { ConfigService } from "@nestjs/config";
import { TypeOrmModuleOptions } from "@nestjs/typeorm";

export const buildTypeOrmOptions = (config: ConfigService): TypeOrmModuleOptions => ({
  type: "postgres",
  host: config.get<string>("DB_HOST"),
  port: config.get<number>("DB_PORT"),
  username: config.get<string>("DB_USER"),
  password: config.get<string>("DB_PASS"),
  database: config.get<string>("DB_NAME"),
  schema: config.get<string>("DB_SCHEMA"),
  autoLoadEntities: true,
  synchronize: false,
  migrationsRun: false,
  logging: config.get<string>("NODE_ENV") === "development" ? ["error", "warn"] : ["error"],
});
