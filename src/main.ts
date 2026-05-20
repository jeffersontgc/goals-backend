import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import { WinstonModule } from "nest-winston";
import * as winston from "winston";

import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: WinstonModule.createLogger({
      transports: [
        new winston.transports.Console({
          format:
            process.env.NODE_ENV === "production"
              ? winston.format.json()
              : winston.format.combine(
                  winston.format.colorize(),
                  winston.format.timestamp(),
                  winston.format.printf(({ timestamp, level, message }) => `${timestamp} [${level}] ${message}`),
                ),
        }),
      ],
    }),
  });

  const config = app.get(ConfigService);

  app.use(helmet({ contentSecurityPolicy: false }));

  const corsOrigins = (config.get<string>("CORS_ORIGINS") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins.length ? corsOrigins : true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const port = config.get<number>("APP_PORT") ?? 4000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`metasapp-be listening on http://localhost:${port}/graphql`);
}

bootstrap();
