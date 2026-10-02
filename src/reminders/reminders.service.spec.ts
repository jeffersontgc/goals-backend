import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { User } from '@/core/users/entities/user.entity';
import { FinanceReminderReader } from '@/finance/reminders-reader/finance-reminder.reader';

import { Reminder } from './entities/reminder.entity';
import {
  LinkedReminderSource,
  ReminderKind,
  ReminderRepeat,
} from './reminder.enums';
import { REMINDER_CLOCK } from './reminder-clock';
import { REMINDER_ERROR_CODES } from './reminders.errors';
import { ReminderDeliveriesRepository } from './reminder-deliveries.repository';
import { RemindersRepository } from './reminders.repository';
import { RemindersService } from './reminders.service';

const NOW = new Date('2026-10-02T15:00:00Z');
const TIME_ZONE = 'America/Managua';
const user = { id: 7, timezone: TIME_ZONE } as User;

const errorCodeOf = async (promise: Promise<unknown>): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return (error as { getResponse: () => { code: string } }).getResponse()
      .code;
  }
  return null;
};

const buildReminder = (overrides: Partial<Reminder> = {}): Reminder =>
  Object.assign(new Reminder(), {
    id: 1,
    uuid: 'rem-1',
    userId: 7,
    kind: ReminderKind.STANDALONE,
    sourceId: null,
    title: 'Renta',
    repeat: ReminderRepeat.MONTHLY,
    anchorDate: '2026-10-15',
    leadDays: 1,
    notifyTime: '09:00:00',
    isEnabled: true,
    doneThrough: null,
    ...overrides,
  });

const buildLinkedReminder = (overrides: Partial<Reminder> = {}): Reminder =>
  buildReminder({
    id: 2,
    uuid: 'rem-2',
    kind: ReminderKind.EXPENSE,
    sourceId: 40,
    title: null,
    repeat: null,
    anchorDate: null,
    ...overrides,
  });

const linkedItem = {
  id: 40,
  uuid: 'exp-1',
  userId: 7,
  name: 'Internet',
  amount: '30.00',
  day: 20,
  activeFrom: '2026-01-01',
  activeTo: null,
  isDeleted: false,
};

describe('RemindersService', () => {
  let service: RemindersService;
  let repo: {
    findAllByUser: jest.Mock;
    findByUuid: jest.Mock;
    findLinked: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
    deleteAllByUser: jest.Mock;
  };
  let deliveries: { deleteAllByUser: jest.Mock; findDelivered: jest.Mock };
  let reader: {
    findByUuid: jest.Mock;
    findByIds: jest.Mock;
    monthStatuses: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      findAllByUser: jest.fn().mockResolvedValue([]),
      findByUuid: jest.fn().mockResolvedValue(null),
      findLinked: jest.fn().mockResolvedValue(null),
      save: jest
        .fn()
        .mockImplementation((value: Reminder) => Promise.resolve(value)),
      softDelete: jest.fn().mockResolvedValue(undefined),
      deleteAllByUser: jest.fn().mockResolvedValue(undefined),
    };
    deliveries = {
      deleteAllByUser: jest.fn().mockResolvedValue(undefined),
      findDelivered: jest.fn().mockResolvedValue([]),
    };
    reader = {
      findByUuid: jest.fn().mockResolvedValue(linkedItem),
      findByIds: jest.fn().mockResolvedValue([linkedItem]),
      monthStatuses: jest.fn().mockResolvedValue(new Map()),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: RemindersRepository, useValue: repo },
        { provide: ReminderDeliveriesRepository, useValue: deliveries },
        { provide: FinanceReminderReader, useValue: reader },
        { provide: REMINDER_CLOCK, useValue: () => NOW },
      ],
    }).compile();
    service = moduleRef.get(RemindersService);
  });

  const createInput = {
    title: 'Renta',
    repeat: ReminderRepeat.MONTHLY,
    anchorDate: '2026-10-15',
    leadDays: 2,
  };

  describe('create', () => {
    it('rechaza ONCE con fecha anterior a hoy en la zona del usuario', async () => {
      const code = await errorCodeOf(
        service.create(user, {
          ...createInput,
          repeat: ReminderRepeat.ONCE,
          anchorDate: '2026-10-01',
        }),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.DATE_IN_PAST);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('acepta ONCE con la fecha de hoy en la zona del usuario', async () => {
      const created = await service.create(user, {
        ...createInput,
        repeat: ReminderRepeat.ONCE,
        anchorDate: '2026-10-02',
      });
      expect(created.anchorDate).toBe('2026-10-02');
    });

    it('guarda un MONTHLY independiente con hora por defecto 09:00', async () => {
      const created = await service.create(user, createInput);
      expect(created).toMatchObject({
        userId: 7,
        kind: ReminderKind.STANDALONE,
        sourceId: null,
        title: 'Renta',
        repeat: ReminderRepeat.MONTHLY,
        anchorDate: '2026-10-15',
        leadDays: 2,
        notifyTime: '09:00',
        isEnabled: true,
      });
      expect(created.uuid).toEqual(expect.any(String));
    });

    it('rechaza una fecha que no existe en el calendario', async () => {
      await expect(
        service.create(user, { ...createInput, anchorDate: '2026-02-30' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('rechaza cambiar el titulo de un recordatorio ligado', async () => {
      repo.findByUuid.mockResolvedValue(buildLinkedReminder());
      const code = await errorCodeOf(
        service.update(user, 'rem-2', { title: 'Otro' }),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.LINKED_FIELD);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('acepta leadDays, notifyTime e isEnabled en un ligado', async () => {
      repo.findByUuid.mockResolvedValue(buildLinkedReminder());
      const updated = await service.update(user, 'rem-2', {
        leadDays: 3,
        notifyTime: '20:30',
        isEnabled: false,
      });
      expect(updated).toMatchObject({
        leadDays: 3,
        notifyTime: '20:30',
        isEnabled: false,
      });
    });

    it('conserva lo ausente y borra note con null en un independiente', async () => {
      repo.findByUuid.mockResolvedValue(
        buildReminder({ note: 'algo', amount: '10.00' }),
      );
      const updated = await service.update(user, 'rem-1', {
        title: '  Alquiler  ',
        note: null as unknown as undefined,
      });
      expect(updated.title).toBe('Alquiler');
      expect(updated.note).toBeNull();
      expect(updated.amount).toBe('10.00');
      expect(updated.leadDays).toBe(1);
    });

    it('al reprogramar un independiente reinicia doneThrough', async () => {
      repo.findByUuid.mockResolvedValue(
        buildReminder({ doneThrough: '2026-10-15' }),
      );
      const updated = await service.update(user, 'rem-1', {
        anchorDate: '2026-11-20',
      });
      expect(updated.doneThrough).toBeNull();
    });

    it('rechaza reprogramar un ONCE al pasado', async () => {
      repo.findByUuid.mockResolvedValue(
        buildReminder({ repeat: ReminderRepeat.ONCE }),
      );
      const code = await errorCodeOf(
        service.update(user, 'rem-1', { anchorDate: '2026-09-01' }),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.DATE_IN_PAST);
    });

    it('editar solo el titulo de un ONCE vencido no lo rechaza', async () => {
      repo.findByUuid.mockResolvedValue(
        buildReminder({
          repeat: ReminderRepeat.ONCE,
          anchorDate: '2026-09-01',
        }),
      );
      const updated = await service.update(user, 'rem-1', { title: 'Nuevo' });
      expect(updated.title).toBe('Nuevo');
    });
  });

  describe('remove', () => {
    it('rechaza borrar un recordatorio ligado', async () => {
      repo.findByUuid.mockResolvedValue(buildLinkedReminder());
      const code = await errorCodeOf(service.remove(user, 'rem-2'));
      expect(code).toBe(REMINDER_ERROR_CODES.LINKED_FIELD);
      expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('borra logicamente un independiente', async () => {
      repo.findByUuid.mockResolvedValue(buildReminder());
      const result = await service.remove(user, 'rem-1');
      expect(repo.softDelete).toHaveBeenCalledWith(1);
      expect(result).toMatchObject({ status: 'ok', uuid: 'rem-1' });
    });
  });

  describe('setLinked', () => {
    const setting = { leadDays: 2, notifyTime: '08:00' };

    it('rechaza un item sin dia', async () => {
      reader.findByUuid.mockResolvedValue({ ...linkedItem, day: null });
      const code = await errorCodeOf(
        service.setLinked(user, LinkedReminderSource.EXPENSE, 'exp-1', setting),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.NEEDS_DUE_DAY);
    });

    it('rechaza un item que no es del usuario o no existe', async () => {
      reader.findByUuid.mockResolvedValue(null);
      const code = await errorCodeOf(
        service.setLinked(user, LinkedReminderSource.EXPENSE, 'exp-x', setting),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.NOT_FOUND);
    });

    it('crea el recordatorio ligado con el ajuste', async () => {
      const created = await service.setLinked(
        user,
        LinkedReminderSource.EXPENSE,
        'exp-1',
        setting,
      );
      expect(reader.findByUuid).toHaveBeenCalledWith(7, 'expense', 'exp-1');
      expect(created).toMatchObject({
        userId: 7,
        kind: ReminderKind.EXPENSE,
        sourceId: 40,
        leadDays: 2,
        notifyTime: '08:00',
        isEnabled: true,
        title: null,
        repeat: null,
        anchorDate: null,
      });
    });

    it('usa 09:00 si no se indica hora', async () => {
      const created = await service.setLinked(
        user,
        LinkedReminderSource.INCOME,
        'inc-1',
        { leadDays: 0 },
      );
      expect(created?.notifyTime).toBe('09:00');
      expect(created?.kind).toBe(ReminderKind.INCOME);
    });

    it('llamado dos veces actualiza el mismo, nunca crea dos', async () => {
      const first = await service.setLinked(
        user,
        LinkedReminderSource.EXPENSE,
        'exp-1',
        setting,
      );
      repo.findLinked.mockResolvedValue(first);
      const second = await service.setLinked(
        user,
        LinkedReminderSource.EXPENSE,
        'exp-1',
        { leadDays: 5, notifyTime: '10:00' },
      );
      expect(second).toBe(first);
      expect(second).toMatchObject({ leadDays: 5, notifyTime: '10:00' });
    });

    it('con null borra logicamente el existente y devuelve null', async () => {
      repo.findLinked.mockResolvedValue(buildLinkedReminder());
      const result = await service.setLinked(
        user,
        LinkedReminderSource.EXPENSE,
        'exp-1',
        null,
      );
      expect(result).toBeNull();
      expect(repo.softDelete).toHaveBeenCalledWith(2);
    });

    it('con null y sin recordatorio no hace nada', async () => {
      const result = await service.setLinked(
        user,
        LinkedReminderSource.EXPENSE,
        'exp-1',
        null,
      );
      expect(result).toBeNull();
      expect(repo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('markDone y nextOccurrence', () => {
    it('markDone fija doneThrough y nextOccurrence pasa a la siguiente', async () => {
      const reminder = buildReminder();
      repo.findByUuid.mockResolvedValue(reminder);
      expect(await service.nextOccurrence(reminder, TIME_ZONE)).toBe(
        '2026-10-15',
      );

      const done = await service.markDone(user, 'rem-1', '2026-10-15');

      expect(done.doneThrough).toBe('2026-10-15');
      expect(await service.nextOccurrence(done, TIME_ZONE)).toBe('2026-11-15');
    });

    it('un ONCE hecho ya no tiene proxima ocurrencia', async () => {
      const reminder = buildReminder({
        repeat: ReminderRepeat.ONCE,
        anchorDate: '2026-10-15',
      });
      repo.findByUuid.mockResolvedValue(reminder);
      const done = await service.markDone(user, 'rem-1', '2026-10-15');
      expect(await service.nextOccurrence(done, TIME_ZONE)).toBeNull();
    });

    it('rechaza una fecha de ocurrencia invalida', async () => {
      repo.findByUuid.mockResolvedValue(buildReminder());
      await expect(
        service.markDone(user, 'rem-1', '15/10/2026'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('no retrocede un doneThrough mas nuevo', async () => {
      repo.findByUuid.mockResolvedValue(
        buildReminder({ doneThrough: '2026-11-15' }),
      );
      const done = await service.markDone(user, 'rem-1', '2026-10-15');
      expect(done.doneThrough).toBe('2026-11-15');
    });

    it('un ligado calcula la ocurrencia con el dia vivo del item', async () => {
      expect(
        await service.nextOccurrence(buildLinkedReminder(), TIME_ZONE),
      ).toBe('2026-10-20');
    });

    it('rechaza markDone en un recordatorio ligado', async () => {
      repo.findByUuid.mockResolvedValue(buildLinkedReminder());
      const code = await errorCodeOf(
        service.markDone(user, 'rem-2', '2026-10-20'),
      );
      expect(code).toBe(REMINDER_ERROR_CODES.LINKED_FIELD);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('un ligado con el mes actual pagado salta al mes siguiente', async () => {
      reader.monthStatuses.mockResolvedValue(
        new Map([['40:2026-10', 'settled']]),
      );
      const reminder = buildLinkedReminder();
      expect(await service.nextOccurrence(reminder, TIME_ZONE)).toBe(
        '2026-11-20',
      );
      expect(reader.monthStatuses).toHaveBeenCalledWith('expense', [
        { itemId: 40, monthKey: '2026-10' },
        { itemId: 40, monthKey: '2026-11' },
      ]);
    });

    it('un ligado con ambos meses saldados no tiene ocurrencia ni alerta', async () => {
      reader.monthStatuses.mockResolvedValue(
        new Map([
          ['40:2026-10', 'settled'],
          ['40:2026-11', 'settled'],
        ]),
      );
      const reminder = buildLinkedReminder();
      expect(await service.nextOccurrence(reminder, TIME_ZONE)).toBeNull();
      expect(await service.nextAlertAt(reminder, TIME_ZONE)).toBeNull();
    });

    it('un ligado cuyo item se borro no tiene ocurrencia', async () => {
      reader.findByIds.mockResolvedValue([{ ...linkedItem, isDeleted: true }]);
      expect(
        await service.nextOccurrence(buildLinkedReminder(), TIME_ZONE),
      ).toBeNull();
    });
  });

  describe('findOne', () => {
    it('lanza NotFound REMINDER_NOT_FOUND si es de otro usuario', async () => {
      await expect(service.findOne(user, 'rem-ajeno')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(await errorCodeOf(service.findOne(user, 'rem-ajeno'))).toBe(
        REMINDER_ERROR_CODES.NOT_FOUND,
      );
      expect(repo.findByUuid).toHaveBeenCalledWith(7, 'rem-ajeno');
    });
  });

  describe('nextAlertAt', () => {
    it('ocurrencia 15/10, 1 dia antes, 09:00 en Managua: 14/10 15:00Z', async () => {
      const alertAt = await service.nextAlertAt(buildReminder(), TIME_ZONE);
      expect(alertAt?.toISOString()).toBe('2026-10-14T15:00:00.000Z');
    });

    it('ligado en su dia de vencimiento antes de la hora: el aviso de hoy (due_day)', async () => {
      reader.findByIds.mockResolvedValue([{ ...linkedItem, day: 2 }]);
      const alertAt = await service.nextAlertAt(
        buildLinkedReminder({ leadDays: 1, notifyTime: '10:00:00' }),
        TIME_ZONE,
      );
      expect(alertAt?.toISOString()).toBe('2026-10-02T16:00:00.000Z');
    });

    it('con el aviso anticipado ya entregado devuelve el del dia de vencimiento', async () => {
      reader.findByIds.mockResolvedValue([{ ...linkedItem, day: 3 }]);
      deliveries.findDelivered.mockResolvedValue([
        { reminderId: 2, occurrenceDate: '2026-10-03', kind: 'advance' },
      ]);
      const alertAt = await service.nextAlertAt(
        buildLinkedReminder({ leadDays: 1 }),
        TIME_ZONE,
      );
      expect(alertAt?.toISOString()).toBe('2026-10-03T15:00:00.000Z');
    });

    it('independiente que ya paso su hora de hoy devuelve la ocurrencia siguiente', async () => {
      const alertAt = await service.nextAlertAt(
        buildReminder({
          anchorDate: '2026-10-02',
          leadDays: 0,
          notifyTime: '08:00:00',
        }),
        TIME_ZONE,
      );
      expect(alertAt?.toISOString()).toBe('2026-11-02T14:00:00.000Z');
    });

    it('al listar lee las entregas de todos los recordatorios en una sola consulta', async () => {
      repo.findAllByUser.mockResolvedValue([
        buildReminder(),
        buildReminder({ id: 5, uuid: 'rem-5' }),
        buildLinkedReminder(),
      ]);
      const listed = await service.list(user);
      await Promise.all(
        listed.map((reminder) => service.nextAlertAt(reminder, TIME_ZONE)),
      );
      expect(deliveries.findDelivered).toHaveBeenCalledTimes(1);
      expect(deliveries.findDelivered).toHaveBeenCalledWith([1, 5, 2]);
    });

    it('es null si el recordatorio esta pausado', async () => {
      expect(
        await service.nextAlertAt(
          buildReminder({ isEnabled: false }),
          TIME_ZONE,
        ),
      ).toBeNull();
    });

    it('es null si no queda ocurrencia', async () => {
      expect(
        await service.nextAlertAt(
          buildReminder({
            repeat: ReminderRepeat.ONCE,
            doneThrough: '2026-10-15',
          }),
          TIME_ZONE,
        ),
      ).toBeNull();
    });
  });

  describe('list y upcoming', () => {
    it('carga los origenes ligados con un findByIds por tipo, no por recordatorio', async () => {
      repo.findAllByUser.mockResolvedValue([
        buildLinkedReminder({ id: 2, sourceId: 40 }),
        buildLinkedReminder({ id: 3, uuid: 'rem-3', sourceId: 41 }),
        buildLinkedReminder({
          id: 4,
          uuid: 'rem-4',
          kind: ReminderKind.INCOME,
          sourceId: 50,
        }),
        buildReminder(),
      ]);
      reader.findByIds.mockImplementation((kind: string, ids: number[]) =>
        Promise.resolve(
          ids.map((id) => ({ ...linkedItem, id, name: `${kind}-${id}` })),
        ),
      );

      const listed = await service.list(user);
      const titles = await Promise.all(
        listed.map((reminder) => service.titleOf(reminder)),
      );

      expect(reader.findByIds).toHaveBeenCalledTimes(2);
      expect(reader.findByIds).toHaveBeenCalledWith('expense', [40, 41]);
      expect(reader.findByIds).toHaveBeenCalledWith('income', [50]);
      expect(titles).toEqual([
        'expense-40',
        'expense-41',
        'income-50',
        'Renta',
      ]);
    });

    it('upcoming excluye un ligado con los meses saldados y list lee estados en lote', async () => {
      repo.findAllByUser.mockResolvedValue([
        buildLinkedReminder({ id: 2, sourceId: 40 }),
        buildLinkedReminder({ id: 3, uuid: 'rem-3', sourceId: 41 }),
      ]);
      reader.findByIds.mockResolvedValue([
        linkedItem,
        { ...linkedItem, id: 41, uuid: 'exp-2' },
      ]);
      reader.monthStatuses.mockResolvedValue(
        new Map([
          ['40:2026-10', 'settled'],
          ['40:2026-11', 'settled'],
        ]),
      );

      const upcoming = await service.upcoming(user, 60);

      expect(upcoming.map((reminder) => reminder.uuid)).toEqual(['rem-3']);
      expect(reader.monthStatuses).toHaveBeenCalledTimes(1);
    });

    it('upcoming filtra por ventana, excluye pausados y ordena por fecha', async () => {
      repo.findAllByUser.mockResolvedValue([
        buildReminder({ id: 1, uuid: 'late', anchorDate: '2026-10-25' }),
        buildReminder({ id: 2, uuid: 'soon', anchorDate: '2026-10-05' }),
        buildReminder({
          id: 3,
          uuid: 'far',
          anchorDate: '2026-12-25',
          repeat: ReminderRepeat.ONCE,
        }),
        buildReminder({
          id: 4,
          uuid: 'paused',
          anchorDate: '2026-10-04',
          isEnabled: false,
        }),
      ]);
      const upcoming = await service.upcoming(user, 30);
      expect(upcoming.map((reminder) => reminder.uuid)).toEqual([
        'soon',
        'late',
      ]);
    });
  });

  it('deleteAllForUser borra recordatorios y avisos con el manager recibido', async () => {
    const manager = {} as never;
    await service.deleteAllForUser(7, manager);
    expect(deliveries.deleteAllByUser).toHaveBeenCalledWith(7, manager);
    expect(repo.deleteAllByUser).toHaveBeenCalledWith(7, manager);
    expect(deliveries.deleteAllByUser.mock.invocationCallOrder[0]).toBeLessThan(
      repo.deleteAllByUser.mock.invocationCallOrder[0],
    );
  });
});
