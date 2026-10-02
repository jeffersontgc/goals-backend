import { DataSource } from 'typeorm';

import { ReminderDeliveriesRepository } from './reminder-deliveries.repository';
import { ReminderDeliveryKind } from './reminder.enums';

describe('ReminderDeliveriesRepository', () => {
  let query: jest.Mock;
  let repository: ReminderDeliveriesRepository;

  beforeEach(() => {
    query = jest.fn();
    repository = new ReminderDeliveriesRepository({
      query,
    } as unknown as DataSource);
  });

  describe('claim', () => {
    it('inserta en bloque con ON CONFLICT DO NOTHING y devuelve solo los ids nuevos', async () => {
      query.mockResolvedValue([{ id: 11 }, { id: 12 }]);

      const ids = await repository.claim([
        {
          userId: 1,
          reminderId: 5,
          occurrenceDate: '2026-10-31',
          kind: ReminderDeliveryKind.ADVANCE,
        },
        {
          userId: 1,
          reminderId: 6,
          occurrenceDate: '2026-10-30',
          kind: ReminderDeliveryKind.DUE_DAY,
        },
      ]);

      expect(ids).toEqual([11, 12]);
      const [sql, params] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('($1, $2, $3, $4), ($5, $6, $7, $8)');
      expect(sql).toContain(
        'ON CONFLICT ("reminderId", "occurrenceDate", "kind") DO NOTHING',
      );
      expect(sql).toContain('RETURNING "id"');
      expect(params).toEqual([
        1,
        5,
        '2026-10-31',
        'advance',
        1,
        6,
        '2026-10-30',
        'due_day',
      ]);
    });

    it('devuelve vacio cuando todas las filas ya estaban reclamadas', async () => {
      query.mockResolvedValue([]);

      const ids = await repository.claim([
        {
          userId: 1,
          reminderId: 5,
          occurrenceDate: '2026-10-31',
          kind: ReminderDeliveryKind.ADVANCE,
        },
      ]);

      expect(ids).toEqual([]);
    });

    it('no consulta la base de datos si no hay filas', async () => {
      await expect(repository.claim([])).resolves.toEqual([]);
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('release', () => {
    it('borra los ids reclamados', async () => {
      query.mockResolvedValue(undefined);

      await repository.release([11, 12]);

      expect(query).toHaveBeenCalledWith(
        'DELETE FROM reminder_deliveries WHERE id = ANY($1)',
        [[11, 12]],
      );
    });

    it('no consulta la base de datos si no hay ids', async () => {
      await repository.release([]);
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('findDelivered', () => {
    it('lee las entregas de varios recordatorios en una sola consulta', async () => {
      const rows = [
        { reminderId: 5, occurrenceDate: '2026-10-31', kind: 'advance' },
      ];
      query.mockResolvedValue(rows);

      expect(await repository.findDelivered([5, 6])).toEqual(rows);
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][1]).toEqual([[5, 6]]);
    });

    it('no consulta la base de datos si no hay ids', async () => {
      expect(await repository.findDelivered([])).toEqual([]);
      expect(query).not.toHaveBeenCalled();
    });
  });
});
