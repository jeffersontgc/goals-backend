import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: WinstonModule.createLogger({
      transports: [
        new winston.transports.Console({
          format:
            process.env.NODE_ENV === 'production'
              ? winston.format.json()
              : winston.format.combine(
                  winston.format.colorize(),
                  winston.format.timestamp(),
                  winston.format.printf(
                    ({ timestamp, level, message }) =>
                      `${timestamp} [${level}] ${message}`,
                  ),
                ),
        }),
      ],
    }),
  });

  const config = app.get(ConfigService);

  // Cierra la conexion a la base y los crons cuando llega SIGTERM/SIGINT, en
  // vez de cortarlos en seco (devops-graceful-shutdown).
  app.enableShutdownHooks();

  const logger = new Logger('bootstrap');

  // Nest captura los errores de los resolvers, NO los del trabajo en segundo
  // plano. Sin esto, una promesa sin manejar en un cron o un listener tumba el
  // proceso sin dejar rastro (error-handle-async-errors).
  process.on('unhandledRejection', (reason) => {
    logger.error(
      'promesa sin manejar',
      reason instanceof Error ? reason.stack : String(reason),
    );
  });

  process.on('uncaughtException', (error: Error) => {
    logger.error('excepcion no capturada', error.stack);
    // Un estado corrupto no se repara en caliente: se cierra ordenado y que el
    // supervisor reinicie.
    void app.close().finally(() => process.exit(1));
  });

  app.use(helmet({ contentSecurityPolicy: false }));

  const corsOrigins = (config.get<string>('CORS_ORIGINS') ?? '')
    .split(',')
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

  const port = config.get<number>('APP_PORT') ?? 4000;
  await app.listen(port);
  logger.log(`goals-backend escuchando en http://localhost:${port}/graphql`);
}

bootstrap();
