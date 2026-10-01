import { QueryFailedError } from 'typeorm';
import { format } from 'winston';

import { safeErrorFormat } from './safe-log.format';

/** Clave donde winston deja la linea final (la MESSAGE de triple-beam). */
const MESSAGE = Symbol.for('message');

const PARAMETERS = ['ana@gmail.com', 'Viaje a Cancun', '1500.00'];

const buildQueryError = (): QueryFailedError =>
  new QueryFailedError(
    'INSERT INTO "history_goals"("goalName", "amount") VALUES ($1, $2)',
    PARAMETERS,
    Object.assign(new Error('null value in column "uuid"'), {
      detail: 'Failing row contains (ana@gmail.com, Viaje a Cancun).',
    }),
  );

/** Serializa como en produccion: safeErrorFormat + JSON. */
const renderAsProduction = (info: Record<string, unknown>): string => {
  const pipeline = format.combine(safeErrorFormat(), format.json());
  const out = pipeline.transform({ level: 'error', message: '', ...info });
  if (!out || typeof out === 'boolean') throw new Error('sin salida');
  return String(out[MESSAGE]);
};

describe('safeErrorFormat', () => {
  it('reduce el Error de logger.error(msg, err) a su stack, sin parametros ni detail', () => {
    const rendered = renderAsProduction({
      message: 'history goal.created failed',
      stack: [buildQueryError()],
    });

    expect(rendered).toContain('history goal.created failed');
    expect(rendered).toContain('QueryFailedError');
    for (const secret of PARAMETERS) {
      expect(rendered).not.toContain(secret);
    }
    expect(rendered).not.toContain('Failing row');
  });

  it('quita los campos sensibles que se esparcen cuando el mensaje es el Error', () => {
    const error = buildQueryError();
    const rendered = renderAsProduction({
      message: error.message,
      error,
      query: error.query,
      parameters: error.parameters,
      driverError: error.driverError,
      detail: 'Failing row contains (ana@gmail.com).',
    });

    for (const secret of PARAMETERS) {
      expect(rendered).not.toContain(secret);
    }
    expect(rendered).not.toContain('Failing row');
  });

  it('deja intacto un stack de texto', () => {
    const rendered = renderAsProduction({
      message: 'promesa sin manejar',
      stack: ['Error: boom\n    at x'],
    });

    expect(rendered).toContain('Error: boom');
  });
});
