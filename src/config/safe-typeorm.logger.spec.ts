import { Logger } from '@nestjs/common';
import { QueryFailedError, Logger as TypeOrmLogger } from 'typeorm';

import { SafeTypeOrmLogger } from './safe-typeorm.logger';

describe('SafeTypeOrmLogger', () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('loguea solo el mensaje de una consulta fallida, nunca la consulta ni sus parametros', () => {
    const query =
      'INSERT INTO "users"("email", "passwordHash", "firstName") VALUES ($1, $2, $3)';
    const parameters = ['ana@gmail.com', '$2b$10$hash', 'Ana'];
    const error = new QueryFailedError(
      query,
      parameters,
      new Error('duplicate key value violates unique constraint'),
    );

    // Tipado como el Logger de TypeORM: asi lo llama el driver, con la consulta
    // y los parametros.
    const typeOrmLogger: TypeOrmLogger = new SafeTypeOrmLogger();
    typeOrmLogger.logQueryError(error, query, parameters);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0][0]);
    expect(logged).toBe(
      'consulta fallida: duplicate key value violates unique constraint',
    );
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
    for (const secret of [...parameters, 'INSERT INTO']) {
      expect(logged).not.toContain(secret);
    }
  });

  it('no loguea las consultas normales', () => {
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const typeOrmLogger: TypeOrmLogger = new SafeTypeOrmLogger();
    typeOrmLogger.logQuery('SELECT 1 WHERE "email" = $1', ['ana@gmail.com']);

    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
