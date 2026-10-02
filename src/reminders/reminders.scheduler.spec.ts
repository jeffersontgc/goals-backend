import { Test } from '@nestjs/testing';

import { AppLanguage, Currency } from '@/common/enums';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { UsersService } from '@/core/users/users.service';
import {
  FinanceReminderReader,
  LinkedItem,
  MonthStatusQuery,
  monthStatusKey,
} from '@/finance/reminders-reader/finance-reminder.reader';
import { PushNotificationsService } from '@/push-notifications/push-notifications.service';

import { Reminder } from './entities/reminder.entity';
import { REMINDER_CLOCK } from './reminder-clock';
import {
  DeliveryClaim,
  ReminderDeliveriesRepository,
} from './reminder-deliveries.repository';
import {
  ReminderDeliveryKind,
  ReminderKind,
  ReminderRepeat,
} from './reminder.enums';
import { RemindersRepository } from './reminders.repository';
import { RemindersScheduler } from './reminders.scheduler';
import { RemindersService } from './reminders.service';

const TIME_ZONE = 'America/Managua';
const USER_ID = 7;
/** 09:00 del 14 de octubre en Managua (UTC-6). */
const AT_NINE_ON_14TH = new Date('2026-10-14T15:00:00Z');

const buildStandalone = (overrides: Partial<Reminder> = {}): Reminder =>
  Object.assign(new Reminder(), {
    id: 1,
    uuid: 'rem-1',
    userId: USER_ID,
    kind: ReminderKind.STANDALONE,
    sourceId: null,
    title: 'Renovar licencia',
    note: null,
    amount: null,
    repeat: ReminderRepeat.ONCE,
    anchorDate: '2026-10-15',
    leadDays: 1,
    notifyTime: '09:00:00',
    isEnabled: true,
    doneThrough: null,
    ...overrides,
  });

const buildLinked = (overrides: Partial<Reminder> = {}): Reminder =>
  buildStandalone({
    id: 2,
    uuid: 'rem-2',
    kind: ReminderKind.EXPENSE,
    sourceId: 40,
    title: null,
    repeat: null,
    anchorDate: null,
    ...overrides,
  });

const internet: LinkedItem = {
  id: 40,
  uuid: 'exp-1',
  userId: USER_ID,
  name: 'Internet',
  amount: '30.00',
  day: 15,
  activeFrom: '2026-01-01',
  activeTo: null,
  isDeleted: false,
};

/**
 * Reclamos como en Postgres: la clave unica (reminderId, occurrenceDate, kind)
 * solo devuelve id la primera vez; `release` borra la fila.
 */
const buildDeliveryStore = () => {
  const rows = new Map<string, number>();
  let nextId = 1;
  const keyOf = (claim: DeliveryClaim): string =>
    `${claim.reminderId}|${claim.occurrenceDate}|${claim.kind}`;
  return {
    claim: jest.fn((claims: DeliveryClaim[]) => {
      const ids = claims.flatMap((claim) => {
        if (rows.has(keyOf(claim))) return [];
        const id = nextId;
        nextId += 1;
        rows.set(keyOf(claim), id);
        return [id];
      });
      return Promise.resolve(ids);
    }),
    release: jest.fn((ids: number[]) => {
      [...rows.entries()]
        .filter(([, id]) => ids.includes(id))
        .forEach(([key]) => rows.delete(key));
      return Promise.resolve();
    }),
  };
};

/** Estados del mes: todo pendiente salvo los meses marcados como saldados. */
const statusesWith = (settledMonthKeys: string[]) =>
  jest.fn((_kind: string, queries: MonthStatusQuery[]) =>
    Promise.resolve(
      new Map(
        queries.map(({ itemId, monthKey }) => [
          monthStatusKey(itemId, monthKey),
          settledMonthKeys.includes(monthKey) ? 'settled' : 'pending',
        ]),
      ),
    ),
  );

describe('RemindersScheduler', () => {
  let scheduler: RemindersScheduler;
  let reminders: {
    findUserIdsWithEnabledReminders: jest.Mock;
    findEnabledByUser: jest.Mock;
  };
  let deliveries: ReturnType<typeof buildDeliveryStore>;
  let reader: { findByIds: jest.Mock; monthStatuses: jest.Mock };
  /** `sendWithOutcome` del servicio de push. */
  let send: jest.Mock;
  let clock: jest.Mock;

  /** Cada llamada devuelve instancias nuevas, como el repositorio real. */
  const givenReminders = (build: () => Reminder[]): void => {
    reminders.findEnabledByUser.mockImplementation(() =>
      Promise.resolve(build()),
    );
  };

  beforeEach(async () => {
    reminders = {
      findUserIdsWithEnabledReminders: jest.fn().mockResolvedValue([USER_ID]),
      findEnabledByUser: jest.fn().mockResolvedValue([]),
    };
    deliveries = buildDeliveryStore();
    reader = {
      findByIds: jest.fn().mockResolvedValue([internet]),
      monthStatuses: statusesWith([]),
    };
    send = jest.fn().mockResolvedValue('sent');
    clock = jest.fn().mockReturnValue(AT_NINE_ON_14TH);

    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersScheduler,
        RemindersService,
        { provide: RemindersRepository, useValue: reminders },
        { provide: ReminderDeliveriesRepository, useValue: deliveries },
        { provide: FinanceReminderReader, useValue: reader },
        {
          provide: PushNotificationsService,
          useValue: { sendWithOutcome: send },
        },
        {
          provide: UsersService,
          useValue: {
            findLocalesByIds: jest.fn((ids: number[]) =>
              Promise.resolve(
                ids.map((id) => ({
                  id,
                  timezone: TIME_ZONE,
                  currency: Currency.NIO,
                })),
              ),
            ),
          },
        },
        {
          provide: UsersConfigService,
          useValue: {
            findLanguagesByUserIds: jest.fn((ids: number[]) =>
              Promise.resolve(new Map(ids.map((id) => [id, AppLanguage.ES]))),
            ),
          },
        },
        { provide: REMINDER_CLOCK, useValue: clock },
      ],
    }).compile();
    scheduler = moduleRef.get(RemindersScheduler);
  });

  it('1. hora exacta: no avisa a las 08:59 locales y si a las 09:00', async () => {
    givenReminders(() => [buildStandalone()]);

    await scheduler.runTick(new Date('2026-10-14T14:59:00Z'));
    expect(send).not.toHaveBeenCalled();

    await scheduler.runTick(new Date('2026-10-14T15:00:00Z'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(USER_ID, {
      title: 'Renovar licencia · mañana',
      body: 'GoalsPay',
      data: {
        type: 'reminder',
        reminderUuid: 'rem-1',
        occurrenceDate: '2026-10-15',
        kind: 'advance',
        sourceKind: 'standalone',
      },
    });
  });

  it('2. de noche en Managua: 23:30 del 14 locales es el 15 en UTC y avisa del 15', async () => {
    givenReminders(() => [buildStandalone({ notifyTime: '23:30:00' })]);

    await scheduler.runTick(new Date('2026-10-15T05:29:00Z'));
    expect(send).not.toHaveBeenCalled();

    await scheduler.runTick(new Date('2026-10-15T05:30:00Z'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      title: 'Renovar licencia · mañana',
      data: { occurrenceDate: '2026-10-15', kind: 'advance' },
    });
  });

  it('2b. puesta al dia: un dia de alerta perdido sale al dia siguiente a la hora, nunca de noche', async () => {
    // Alerta el 13 (anticipacion 2), vence el 15; hoy es 14.
    givenReminders(() => [buildStandalone({ leadDays: 2 })]);

    await scheduler.runTick(new Date('2026-10-14T06:15:00Z'));
    await scheduler.runTick(new Date('2026-10-14T14:59:00Z'));
    expect(send).not.toHaveBeenCalled();
    expect(deliveries.claim).not.toHaveBeenCalled();

    await scheduler.runTick(new Date('2026-10-14T15:00:00Z'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      title: 'Renovar licencia · mañana',
      data: { occurrenceDate: '2026-10-15', kind: 'advance' },
    });
  });

  it('3. ya pagado: un mes saldado no avisa ni reclama', async () => {
    givenReminders(() => [buildLinked()]);
    reader.monthStatuses = statusesWith(['2026-10']);

    await scheduler.runTick(AT_NINE_ON_14TH);

    expect(send).not.toHaveBeenCalled();
    expect(deliveries.claim).not.toHaveBeenCalled();
  });

  describe('4. vence hoy', () => {
    /** 10:00 del 15 en Managua: el dia del vencimiento, pasada la hora. */
    const onDueDay = new Date('2026-10-15T16:00:00Z');

    it('con anticipacion 2 y el mes pendiente da un solo aviso due_day', async () => {
      givenReminders(() => [buildLinked({ leadDays: 2 })]);

      const alerts = await scheduler.collectDueAlerts(USER_ID, onDueDay);

      expect(alerts).toEqual([
        {
          reminderId: 2,
          reminderUuid: 'rem-2',
          userId: USER_ID,
          occurrenceDate: '2026-10-15',
          kind: ReminderDeliveryKind.DUE_DAY,
          sourceKind: ReminderKind.EXPENSE,
          sourceUuid: 'exp-1',
          title: 'Internet',
          amount: '30.00',
          note: null,
          daysUntil: 0,
        },
      ]);
      await scheduler.runTick(onDueDay);
      expect(send).toHaveBeenCalledWith(USER_ID, {
        title: 'Internet vence hoy y sigue pendiente',
        body: new Intl.NumberFormat('es-NI', {
          style: 'currency',
          currency: 'NIO',
        }).format(30),
        data: {
          type: 'reminder',
          reminderUuid: 'rem-2',
          occurrenceDate: '2026-10-15',
          kind: 'due_day',
          sourceKind: 'expense',
          sourceUuid: 'exp-1',
        },
      });
    });

    it('con anticipacion 0 solo hay advance, nunca due_day', async () => {
      givenReminders(() => [buildLinked({ leadDays: 0 })]);

      const alerts = await scheduler.collectDueAlerts(USER_ID, onDueDay);

      expect(alerts.map((alert) => alert.kind)).toEqual([
        ReminderDeliveryKind.ADVANCE,
      ]);
    });
  });

  it('5. marcado sin pagar otra vez antes del vencimiento: vuelve a avisar', async () => {
    givenReminders(() => [buildLinked()]);
    reader.monthStatuses = statusesWith(['2026-10']);

    await scheduler.runTick(AT_NINE_ON_14TH);
    expect(send).not.toHaveBeenCalled();

    reader.monthStatuses = statusesWith([]);
    await scheduler.runTick(new Date('2026-10-14T15:15:00Z'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      title: 'Internet vence mañana',
    });
  });

  it('6. dos corridas en paralelo envian una sola vez', async () => {
    givenReminders(() => [buildStandalone()]);

    await Promise.all([
      scheduler.runTick(AT_NINE_ON_14TH),
      scheduler.runTick(AT_NINE_ON_14TH),
    ]);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('7. si el envio falla libera el reclamo y la siguiente corrida reintenta', async () => {
    givenReminders(() => [buildStandalone()]);
    send.mockResolvedValueOnce('failed');

    await scheduler.runTick(AT_NINE_ON_14TH);
    expect(deliveries.release).toHaveBeenCalledWith([1]);

    await scheduler.runTick(new Date('2026-10-14T15:15:00Z'));
    expect(send).toHaveBeenCalledTimes(2);
    expect(deliveries.release).toHaveBeenCalledTimes(1);
  });

  it('7b. sin dispositivos libera el reclamo: avisa cuando registre uno', async () => {
    givenReminders(() => [buildStandalone()]);
    send.mockResolvedValueOnce('no_tokens');

    await scheduler.runTick(AT_NINE_ON_14TH);
    expect(deliveries.release).toHaveBeenCalledWith([1]);

    await scheduler.runTick(new Date('2026-10-14T15:15:00Z'));
    expect(send).toHaveBeenCalledTimes(2);
    expect(deliveries.release).toHaveBeenCalledTimes(1);
  });

  it('7c. si el envio lanza (no deberia) tambien libera el reclamo', async () => {
    givenReminders(() => [buildStandalone()]);
    send.mockRejectedValueOnce(new Error('inesperado'));

    await scheduler.runTick(AT_NINE_ON_14TH);

    expect(deliveries.release).toHaveBeenCalledWith([1]);
  });

  it('8. tres avisos del mismo usuario van en un solo push agrupado', async () => {
    givenReminders(() => [
      buildStandalone({ id: 1, uuid: 'rem-1' }),
      buildStandalone({ id: 3, uuid: 'rem-3', title: 'Seguro' }),
      buildLinked(),
    ]);

    await scheduler.runTick(AT_NINE_ON_14TH);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(USER_ID, {
      title: 'Recordatorios',
      body: 'Tienes 3 pagos y recordatorios próximos',
      data: { type: 'reminders' },
    });
  });

  describe('9. pausado y hecho', () => {
    it('pausado no avisa', async () => {
      givenReminders(() => [buildStandalone({ isEnabled: false })]);

      await scheduler.runTick(AT_NINE_ON_14TH);

      expect(send).not.toHaveBeenCalled();
      expect(deliveries.claim).not.toHaveBeenCalled();
    });

    it('con doneThrough en la ocurrencia o despues no avisa', async () => {
      givenReminders(() => [
        buildStandalone({ doneThrough: '2026-10-15' }),
        buildLinked({ doneThrough: '2026-10-20' }),
      ]);

      await scheduler.runTick(AT_NINE_ON_14TH);

      expect(send).not.toHaveBeenCalled();
      expect(deliveries.claim).not.toHaveBeenCalled();
    });
  });

  it('10. ocurrencia pasada (el servidor estuvo caido): no avisa', async () => {
    givenReminders(() => [
      buildStandalone({ anchorDate: '2026-10-12' }),
      buildLinked({ leadDays: 3 }),
    ]);
    reader.findByIds.mockResolvedValue([{ ...internet, day: 12 }]);

    await scheduler.runTick(AT_NINE_ON_14TH);

    expect(send).not.toHaveBeenCalled();
    expect(deliveries.claim).not.toHaveBeenCalled();
  });

  it('11. el error de un usuario no frena a los demas', async () => {
    const otherUserId = 8;
    reminders.findUserIdsWithEnabledReminders.mockResolvedValue([
      USER_ID,
      otherUserId,
    ]);
    reminders.findEnabledByUser.mockImplementation((userId: number) =>
      userId === USER_ID
        ? Promise.reject(new Error('db caida'))
        : Promise.resolve([buildStandalone({ userId: otherUserId })]),
    );

    await expect(scheduler.runTick(AT_NINE_ON_14TH)).resolves.toBeUndefined();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(otherUserId);
  });

  describe('tick', () => {
    it('corre con la hora del reloj', async () => {
      givenReminders(() => [buildStandalone()]);

      await scheduler.tick();

      expect(clock).toHaveBeenCalled();
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('nunca relanza aunque falle la lectura de usuarios', async () => {
      reminders.findUserIdsWithEnabledReminders.mockRejectedValue(
        new Error('db caida'),
      );

      await expect(scheduler.tick()).resolves.toBeUndefined();
      expect(send).not.toHaveBeenCalled();
    });
  });
});
