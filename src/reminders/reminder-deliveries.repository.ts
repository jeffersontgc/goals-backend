import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { ReminderDelivery } from './entities/reminder-delivery.entity';
import { ReminderDeliveryKind } from './reminder.enums';

/** Aviso que el job quiere enviar y debe reclamar antes. */
export interface DeliveryClaim {
  userId: number;
  reminderId: number;
  occurrenceDate: string;
  kind: ReminderDeliveryKind;
}

/** Aviso ya reclamado o enviado de una ocurrencia. */
export interface DeliveredAlert {
  reminderId: number;
  occurrenceDate: string;
  kind: ReminderDeliveryKind;
}

const COLUMNS_PER_CLAIM = 4;

@Injectable()
export class ReminderDeliveriesRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Reclama los avisos: inserta y devuelve solo los ids de las filas nuevas.
   * Lo que ya existia (otra corrida lo reclamo antes) se omite, asi dos ticks
   * en paralelo nunca envian el mismo aviso.
   */
  async claim(rows: DeliveryClaim[]): Promise<number[]> {
    if (rows.length === 0) return [];
    const placeholders = rows
      .map((_, index) => {
        const base = index * COLUMNS_PER_CLAIM;
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`;
      })
      .join(', ');
    const params = rows.flatMap((row) => [
      row.userId,
      row.reminderId,
      row.occurrenceDate,
      row.kind,
    ]);
    const inserted: { id: number }[] = await this.dataSource.query(
      `
      INSERT INTO reminder_deliveries ("userId", "reminderId", "occurrenceDate", "kind")
      VALUES ${placeholders}
      ON CONFLICT ("reminderId", "occurrenceDate", "kind") DO NOTHING
      RETURNING "id"
      `,
      params,
    );
    return inserted.map((row) => row.id);
  }

  /** Avisos ya entregados de varios recordatorios, en una sola consulta. */
  async findDelivered(reminderIds: number[]): Promise<DeliveredAlert[]> {
    if (reminderIds.length === 0) return [];
    return this.dataSource.query(
      `
      SELECT "reminderId", "occurrenceDate"::text AS "occurrenceDate", "kind"
      FROM reminder_deliveries
      WHERE "reminderId" = ANY($1)
      `,
      [reminderIds],
    );
  }

  /** Libera un reclamo cuando el envio fallo, para que el proximo tick reintente. */
  async release(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await this.dataSource.query(
      `DELETE FROM reminder_deliveries WHERE id = ANY($1)`,
      [ids],
    );
  }

  /** Borrado de cuenta, en la transaccion del llamador. */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(ReminderDelivery).delete({ userId });
  }
}
