import { ConfigService } from "@nestjs/config";
import { TypeOrmModuleOptions } from "@nestjs/typeorm";

import { SafeTypeOrmLogger } from "./safe-typeorm.logger";

export const buildTypeOrmOptions = (config: ConfigService): TypeOrmModuleOptions => {
  const isDevelopment = config.get<string>("NODE_ENV") === "development";
  return {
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
    logging: isDevelopment ? ["error", "warn"] : ["error"],
    // Fuera de desarrollo, una consulta fallida no imprime sus parametros (datos
    // personales): ver SafeTypeOrmLogger. En desarrollo sigue el de consola.
    ...(isDevelopment ? {} : { logger: new SafeTypeOrmLogger() }),
  };
};
