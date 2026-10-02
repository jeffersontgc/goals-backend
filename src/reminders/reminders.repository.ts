import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Reminder } from './entities/reminder.entity';
import { LinkedReminderSource, ReminderKind } from './reminder.enums';

/** Cada fuente ligada corresponde al `kind` del mismo nombre en la tabla. */
const KIND_BY_SOURCE: Record<LinkedReminderSource, ReminderKind> = {
  [LinkedReminderSource.EXPENSE]: ReminderKind.EXPENSE,
  [LinkedReminderSource.INCOME]: ReminderKind.INCOME,
};

@Injectable()
export class RemindersRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Reminder)
    private readonly repo: Repository<Reminder>,
  ) {}

  /** Recordatorios activos (no borrados, no pausados) de un usuario. */
  findEnabledByUser(userId: number): Promise<Reminder[]> {
    return this.repo.find({
      where: { userId, isEnabled: true },
      order: { id: 'ASC' },
    });
  }

  /** Todos los recordatorios vivos del usuario, pausados y hechos incluidos. */
  findAllByUser(userId: number): Promise<Reminder[]> {
    return this.repo.find({ where: { userId }, order: { id: 'ASC' } });
  }

  /** Usuarios con al menos un recordatorio activo: los que el job recorre. */
  async findUserIdsWithEnabledReminders(): Promise<number[]> {
    const rows: { userId: number }[] = await this.dataSource.query(
      `
      SELECT DISTINCT r."userId" AS "userId"
      FROM reminders r
      WHERE r."isEnabled" = true
        AND r."deletedAt" IS NULL
      `,
    );
    return rows.map((row) => row.userId);
  }

  findByUuid(userId: number, uuid: string): Promise<Reminder | null> {
    return this.repo.findOne({ where: { userId, uuid } });
  }

  /** Recordatorio ligado a un gasto fijo o ingreso, si existe y no esta borrado. */
  findLinked(
    userId: number,
    kind: LinkedReminderSource,
    sourceId: number,
  ): Promise<Reminder | null> {
    return this.repo.findOne({
      where: { userId, kind: KIND_BY_SOURCE[kind], sourceId },
    });
  }

  save(reminder: Reminder): Promise<Reminder> {
    return this.repo.save(reminder);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente. En la transaccion del llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(Reminder).delete({ userId });
  }

  /** Borra logicamente el recordatorio ligado cuando se elimina su origen. */
  async deleteLinkedBySource(
    kind: LinkedReminderSource,
    sourceId: number,
  ): Promise<void> {
    await this.repo.softDelete({ kind: KIND_BY_SOURCE[kind], sourceId });
  }
}
