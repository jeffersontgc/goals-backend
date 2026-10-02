import { Test } from '@nestjs/testing';

import { PushNotificationsService } from './push-notifications.service';
import { PushRemindersRepository } from './push-reminders.repository';
import { PushRemindersService } from './push-reminders.service';

describe('PushRemindersService', () => {
  const send = jest.fn().mockResolvedValue(undefined);
  const findUsersWithReminders = jest.fn().mockResolvedValue([]);
  let service: PushRemindersService;

  beforeEach(async () => {
    send.mockClear();
    findUsersWithReminders.mockClear();

    const moduleRef = await Test.createTestingModule({
      providers: [
        PushRemindersService,
        { provide: PushNotificationsService, useValue: { send } },
        {
          provide: PushRemindersRepository,
          useValue: { findUsersWithReminders },
        },
      ],
    }).compile();

    service = moduleRef.get(PushRemindersService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('dailyReminderTick', () => {
    it('avisa al usuario cuya hora local coincide con su recordatorio', async () => {
      // 02:00Z son las 20:00 en America/Guatemala
      jest.useFakeTimers().setSystemTime(new Date('2026-04-01T02:00:00Z'));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: 'America/Guatemala', reminderHour: 20 },
      ]);

      await service.dailyReminderTick();

      expect(send).toHaveBeenCalledWith(7, {
        title: 'Recordatorio',
        body: '¿Avanzaste hoy en tus metas?',
        data: { type: 'daily_reminder' },
      });
    });

    it('no avisa si la hora local no coincide', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-04-01T02:00:00Z'));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: 'America/Guatemala', reminderHour: 9 },
      ]);

      await service.dailyReminderTick();

      expect(send).not.toHaveBeenCalled();
    });

    it('respeta zonas distintas en el mismo tick', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-04-01T02:00:00Z'));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: 'America/Guatemala', reminderHour: 20 },
        { id: 8, timezone: 'UTC', reminderHour: 2 },
        { id: 9, timezone: 'UTC', reminderHour: 20 },
      ]);

      await service.dailyReminderTick();

      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls.map((call) => call[0]).sort()).toEqual([7, 8]);
    });
  });
});
