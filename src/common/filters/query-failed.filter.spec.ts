import { ArgumentsHost } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { QueryFailedError } from 'typeorm';

import { QueryFailedFilter } from './query-failed.filter';

const host = {} as ArgumentsHost;

describe('QueryFailedFilter', () => {
  const filter = new QueryFailedFilter();

  it('traduce la violacion de restriccion unica a un GraphQLError de conflicto', () => {
    const error = new QueryFailedError('INSERT ...', [], {
      code: '23505',
      detail: 'Key ("email")=(a@b.com) already exists.',
    } as never);

    const result = filter.catch(error, host);

    expect(result).toBeInstanceOf(GraphQLError);
    expect((result as GraphQLError).extensions?.code).toBe('CONFLICT');
  });

  it('no filtra el SQL ni el detalle crudo al cliente', () => {
    const error = new QueryFailedError(
      'INSERT INTO users (passwordHash) VALUES ...',
      [],
      {
        code: '23505',
        detail: 'Key ("email")=(secreto@b.com) already exists.',
      } as never,
    );

    const result = filter.catch(error, host);

    expect(result.message).not.toContain('INSERT');
    expect(result.message).not.toContain('secreto@b.com');
    expect(result.message).not.toContain('passwordHash');
  });

  it('devuelve el error tal cual si no es una violacion de unicidad', () => {
    const error = new QueryFailedError('SELECT ...', [], {
      code: '42703',
    } as never);

    const result = filter.catch(error, host);

    expect(result).toBe(error);
  });
});
