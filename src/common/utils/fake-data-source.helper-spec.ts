import { DataSource, EntityManager, QueryFailedError } from 'typeorm';

/**
 * Apoyo de los tests de idempotencia. El sufijo `-spec.ts` lo deja fuera del
 * build (`**\/*spec.ts`) sin que jest lo tome por una suite (`.spec.ts`).
 */

/** DataSource falso: `transaction` ejecuta el callback con un manager de mentira. */
export const buildFakeDataSource = () => {
  const manager = { name: 'tx-manager' } as unknown as EntityManager;
  const readManager = { name: 'read-manager' } as unknown as EntityManager;
  const dataSource = {
    manager: readManager,
    transaction: jest.fn(
      async <T>(work: (used: EntityManager) => Promise<T>): Promise<T> =>
        work(manager),
    ),
  };
  return {
    dataSource: dataSource as unknown as DataSource,
    transaction: dataSource.transaction,
    manager,
    readManager,
  };
};

/** El error que lanza el driver al violar el indice unico `indexName`. */
export const buildUniqueViolation = (indexName: string): QueryFailedError =>
  new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('duplicate key value'), {
      code: '23505',
      constraint: indexName,
    }),
  );
