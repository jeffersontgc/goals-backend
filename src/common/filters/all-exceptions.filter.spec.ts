import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { GraphQLError } from 'graphql';

import { codedError } from '@/common/errors/coded-error';

import { AllExceptionsFilter } from './all-exceptions.filter';

const host = {} as ArgumentsHost;

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
  });

  it('deja pasar intacto un GraphQLError ya armado (el que emite QueryFailedFilter)', () => {
    const error = new GraphQLError('El registro ya existe', {
      extensions: { code: 'CONFLICT' },
    });

    const result = filter.catch(error, host);

    expect(result).toBe(error);
  });

  it.each([
    [HttpStatus.BAD_REQUEST, 'BAD_REQUEST'],
    [HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED'],
    [HttpStatus.FORBIDDEN, 'FORBIDDEN'],
    [HttpStatus.NOT_FOUND, 'NOT_FOUND'],
    [HttpStatus.CONFLICT, 'CONFLICT'],
    [HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS'],
  ])(
    'traduce una HttpException con status %i al codigo GraphQL %s',
    (status, expectedCode) => {
      const exception = new HttpException('mensaje de dominio', status);

      const result = filter.catch(exception, host) as GraphQLError;

      expect(result).toBeInstanceOf(GraphQLError);
      expect(result.message).toBe('mensaje de dominio');
      expect(result.extensions?.code).toBe(expectedCode);
    },
  );

  it('usa el codigo de dominio y sus extensiones cuando la excepcion lleva codedError', () => {
    const exception = new BadRequestException(
      codedError('INSUFFICIENT_BALANCE', 'sin saldo', { available: 12.5 }),
    );

    const result = filter.catch(exception, host) as GraphQLError;

    expect(result.message).toBe('sin saldo');
    expect(result.extensions?.code).toBe('INSUFFICIENT_BALANCE');
    expect(result.extensions?.available).toBe(12.5);
  });

  it('traduce una HttpException con status sin entrada en la tabla al codigo generico', () => {
    const exception = new HttpException(
      'no implementado',
      HttpStatus.NOT_IMPLEMENTED,
    );

    const result = filter.catch(exception, host) as GraphQLError;

    expect(result).toBeInstanceOf(GraphQLError);
    expect(result.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
  });

  it('loguea y devuelve un error generico para lo que no es HttpException ni GraphQLError', () => {
    const loggerSpy = jest
      .spyOn((filter as unknown as { logger: Logger }).logger, 'error')
      .mockImplementation(() => undefined);

    const result = filter.catch(
      new Error('fallo interno inesperado'),
      host,
    ) as GraphQLError;

    expect(result).toBeInstanceOf(GraphQLError);
    expect(result.extensions?.code).toBe('INTERNAL_SERVER_ERROR');
    expect(result.message).toBe('Ocurrio un error inesperado');
    expect(loggerSpy).toHaveBeenCalled();

    loggerSpy.mockRestore();
  });
});
