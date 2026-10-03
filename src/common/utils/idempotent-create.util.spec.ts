import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

import {
  buildFakeDataSource,
  buildUniqueViolation,
} from './fake-data-source.helper-spec';
import {
  createOnce,
  isUniqueViolationOn,
  keyReusedConflict,
} from './idempotent-create.util';

const INDEX = 'uq_test_user_idempotencyKey';
const KEY = '5b0b8d5e-3f0c-4a53-9c9e-4a3a0f7f9e11';

interface Row {
  uuid: string;
}

describe('isUniqueViolationOn', () => {
  it('reconoce el 23505 del indice indicado', () => {
    expect(isUniqueViolationOn(buildUniqueViolation(INDEX), INDEX)).toBe(true);
  });

  it('no confunde otro indice, otro codigo ni otro tipo de error', () => {
    expect(isUniqueViolationOn(buildUniqueViolation('otro'), INDEX)).toBe(
      false,
    );
    const otherCode = new QueryFailedError(
      'q',
      [],
      Object.assign(new Error('x'), { code: '23503', constraint: INDEX }),
    );
    expect(isUniqueViolationOn(otherCode, INDEX)).toBe(false);
    expect(isUniqueViolationOn(new Error('boom'), INDEX)).toBe(false);
  });
});

describe('createOnce', () => {
  const build = () => {
    const fake = buildFakeDataSource();
    const findExisting = jest.fn<Promise<Row | null>, [string, unknown]>();
    findExisting.mockResolvedValue(null);
    const write = jest.fn(async () => ({ uuid: 'nuevo' }));
    const assertSamePayload = jest.fn();
    const prepare = jest.fn(async () => undefined);
    const run = (key: string | undefined) =>
      createOnce<Row>({
        dataSource: fake.dataSource,
        idempotencyKey: key,
        indexName: INDEX,
        findExisting,
        assertSamePayload,
        write,
        prepare,
      });
    return { fake, findExisting, write, assertSamePayload, prepare, run };
  };

  it('sin llave escribe siempre y no consulta nada', async () => {
    const { run, write, findExisting, prepare } = build();

    const result = await run(undefined);

    expect(result).toEqual({ entity: { uuid: 'nuevo' }, replayed: false });
    expect(write).toHaveBeenCalledTimes(1);
    expect(findExisting).not.toHaveBeenCalled();
    expect(prepare).toHaveBeenCalledTimes(1);
  });

  it('con llave nueva escribe una vez, en la misma transaccion que el chequeo', async () => {
    const { run, write, findExisting, fake } = build();

    const result = await run(KEY);

    expect(result.replayed).toBe(false);
    expect(write).toHaveBeenCalledTimes(1);
    expect(findExisting).toHaveBeenCalledWith(KEY, fake.manager);
    expect(fake.transaction).toHaveBeenCalledTimes(1);
  });

  it('con llave ya usada devuelve la fila existente y no escribe', async () => {
    const { run, write, findExisting } = build();
    findExisting.mockResolvedValue({ uuid: 'existente' });

    const result = await run(KEY);

    expect(result).toEqual({ entity: { uuid: 'existente' }, replayed: true });
    expect(write).not.toHaveBeenCalled();
  });

  it('con la llave ya usada para otro contenido propaga el Conflict', async () => {
    const { run, write, findExisting, assertSamePayload } = build();
    findExisting.mockResolvedValue({ uuid: 'existente' });
    assertSamePayload.mockImplementation(() => {
      throw keyReusedConflict();
    });

    await expect(run(KEY)).rejects.toBeInstanceOf(ConflictException);
    expect(write).not.toHaveBeenCalled();
  });

  it('carrera: ante el 23505 del indice relee y devuelve la fila ganadora', async () => {
    const { run, write, findExisting, fake } = build();
    findExisting
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ uuid: 'ganadora' });
    write.mockRejectedValueOnce(buildUniqueViolation(INDEX));

    const result = await run(KEY);

    expect(result).toEqual({ entity: { uuid: 'ganadora' }, replayed: true });
    expect(findExisting).toHaveBeenLastCalledWith(KEY, fake.readManager);
  });

  it('carrera con otro contenido: Conflict', async () => {
    const { run, write, findExisting, assertSamePayload } = build();
    findExisting
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ uuid: 'ganadora' });
    write.mockRejectedValueOnce(buildUniqueViolation(INDEX));
    assertSamePayload.mockImplementation(() => {
      throw keyReusedConflict();
    });

    await expect(run(KEY)).rejects.toBeInstanceOf(ConflictException);
  });

  it('un 23505 de otro indice no se traga', async () => {
    const { run, write } = build();
    const other = buildUniqueViolation('uq_otro');
    write.mockRejectedValueOnce(other);

    await expect(run(KEY)).rejects.toBe(other);
  });

  it('si tras el 23505 no hay fila que releer, relanza el error original', async () => {
    const { run, write } = build();
    const violation = buildUniqueViolation(INDEX);
    write.mockRejectedValueOnce(violation);

    await expect(run(KEY)).rejects.toBe(violation);
  });
});
