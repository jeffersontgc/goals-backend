import { ArgumentsHost, Catch } from '@nestjs/common';
import { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { QueryFailedError } from 'typeorm';

/** Codigo de Postgres para violacion de restriccion unica. */
const UNIQUE_VIOLATION = '23505';

/**
 * Traduce los errores del ORM a errores de dominio: un duplicado es un
 * conflicto del cliente, no un fallo del servidor.
 *
 * Se emite un GraphQLError con `code: 'CONFLICT'` explicito y no un
 * ConflictException, porque @nestjs/apollo no tiene el 409 en su tabla de
 * mapeo y lo convertiria en INTERNAL_SERVER_ERROR — justo lo que este filtro
 * existe para evitar.
 *
 * Nunca se refleja el SQL ni el `detail` de Postgres, que llevan valores del
 * usuario y nombres de columna (security-sanitize-output).
 */
@Catch(QueryFailedError)
export class QueryFailedFilter implements GqlExceptionFilter {
  catch(exception: QueryFailedError, _host: ArgumentsHost): Error {
    const code = (exception.driverError as { code?: string } | undefined)?.code;

    if (code === UNIQUE_VIOLATION) {
      return new GraphQLError('El registro ya existe', {
        extensions: { code: 'CONFLICT' },
      });
    }

    return exception;
  }
}
