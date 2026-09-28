import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';

import { isCodedErrorBody } from '@/common/errors/coded-error';

/**
 * Codigo GraphQL por estado HTTP. No se delega al driver: la tabla
 * `apolloPredefinedExceptions` de @nestjs/apollo no incluye 403, 404 ni 409, asi
 * que un NotFoundException llegaria al cliente como INTERNAL_SERVER_ERROR con el
 * mensaje correcto y el codigo inutil. El app decide que mostrar por el codigo.
 */
const CODE_BY_STATUS: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHENTICATED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
};

/**
 * Red de seguridad y traductor de codigos.
 *
 * - Un GraphQLError ya armado pasa intacto (lo emite QueryFailedFilter).
 * - Una HttpException se convierte en GraphQLError con su codigo explicito.
 * - Cualquier otra cosa se loguea con stack y sale generica, sin filtrar detalles.
 */
@Catch()
export class AllExceptionsFilter implements GqlExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, _host: ArgumentsHost): Error {
    if (exception instanceof GraphQLError) {
      return exception;
    }

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      // Un error de dominio con codigo propio (INSUFFICIENT_BALANCE...) gana
      // al codigo generico por estado: el app decide el mensaje por el codigo.
      if (isCodedErrorBody(body)) {
        return new GraphQLError(body.message, {
          extensions: { ...body.extensions, code: body.code },
        });
      }
      const status = exception.getStatus();
      return new GraphQLError(exception.message, {
        extensions: {
          code: CODE_BY_STATUS[status] ?? 'INTERNAL_SERVER_ERROR',
        },
      });
    }

    this.logger.error(
      exception instanceof Error
        ? exception.message
        : 'excepcion no identificada',
      exception instanceof Error ? exception.stack : undefined,
    );

    return new GraphQLError('Ocurrio un error inesperado', {
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
  }
}
