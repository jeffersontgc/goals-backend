import { AppLanguage, Currency } from '@/common/enums';

import { DueAlert, buildNotification } from './reminder-copy';
import { ReminderDeliveryKind, ReminderKind } from './reminder.enums';

const buildAlert = (overrides: Partial<DueAlert> = {}): DueAlert => ({
  reminderId: 1,
  reminderUuid: 'rem-1',
  userId: 7,
  occurrenceDate: '2026-10-15',
  kind: ReminderDeliveryKind.ADVANCE,
  sourceKind: ReminderKind.EXPENSE,
  sourceUuid: 'exp-1',
  title: 'Internet',
  amount: null,
  note: null,
  daysUntil: 3,
  ...overrides,
});

const titleOf = (overrides: Partial<DueAlert>, language: AppLanguage): string =>
  buildNotification([buildAlert(overrides)], language, Currency.NIO).title;

describe('buildNotification', () => {
  describe('gasto ligado', () => {
    const expense = { sourceKind: ReminderKind.EXPENSE };

    it.each([
      [AppLanguage.ES, 3, 'Internet vence en 3 días'],
      [AppLanguage.ES, 1, 'Internet vence mañana'],
      [AppLanguage.ES, 0, 'Internet vence hoy y sigue pendiente'],
      [AppLanguage.EN, 3, 'Internet is due in 3 days'],
      [AppLanguage.EN, 1, 'Internet is due tomorrow'],
      [AppLanguage.EN, 0, 'Internet is due today and still pending'],
    ])('aviso anticipado en %s a %i dias', (language, daysUntil, expected) => {
      expect(titleOf({ ...expense, daysUntil }, language)).toBe(expected);
    });

    it.each([
      [AppLanguage.ES, 'Internet vence hoy y sigue pendiente'],
      [AppLanguage.EN, 'Internet is due today and still pending'],
    ])('aviso del dia en %s', (language, expected) => {
      expect(
        titleOf(
          { ...expense, kind: ReminderDeliveryKind.DUE_DAY, daysUntil: 0 },
          language,
        ),
      ).toBe(expected);
    });
  });

  describe('ingreso ligado', () => {
    const income = { sourceKind: ReminderKind.INCOME, title: 'Salario' };

    it.each([
      [AppLanguage.ES, 3, 'Salario: lo recibes en 3 días'],
      [AppLanguage.ES, 1, 'Salario: lo recibes mañana'],
      [AppLanguage.ES, 0, 'Salario: lo recibes hoy'],
      [AppLanguage.EN, 3, 'Salario: arrives in 3 days'],
      [AppLanguage.EN, 1, 'Salario: arrives tomorrow'],
      [AppLanguage.EN, 0, 'Salario: arrives today'],
    ])('en %s a %i dias', (language, daysUntil, expected) => {
      expect(titleOf({ ...income, daysUntil }, language)).toBe(expected);
    });
  });

  describe('independiente', () => {
    const standalone = {
      sourceKind: ReminderKind.STANDALONE,
      sourceUuid: null,
      title: 'Renovar licencia',
    };

    it.each([
      [AppLanguage.ES, 3, 'Renovar licencia · en 3 días'],
      [AppLanguage.ES, 1, 'Renovar licencia · mañana'],
      [AppLanguage.ES, 0, 'Renovar licencia · hoy'],
      [AppLanguage.EN, 3, 'Renovar licencia · in 3 days'],
      [AppLanguage.EN, 1, 'Renovar licencia · tomorrow'],
      [AppLanguage.EN, 0, 'Renovar licencia · today'],
    ])('en %s a %i dias', (language, daysUntil, expected) => {
      expect(titleOf({ ...standalone, daysUntil }, language)).toBe(expected);
    });
  });

  describe('cuerpo de un aviso suelto', () => {
    it('sin monto ni nota es "GoalsPay"', () => {
      const { body } = buildNotification(
        [buildAlert()],
        AppLanguage.ES,
        Currency.NIO,
      );
      expect(body).toBe('GoalsPay');
    });

    it('lleva el monto con la moneda del usuario y el idioma', () => {
      const alert = buildAlert({ amount: '1500.00' });
      expect(
        buildNotification([alert], AppLanguage.ES, Currency.NIO).body,
      ).toBe(
        new Intl.NumberFormat('es-NI', {
          style: 'currency',
          currency: 'NIO',
        }).format(1500),
      );
      expect(
        buildNotification([alert], AppLanguage.EN, Currency.USD).body,
      ).toBe('$1,500.00');
    });

    it('junta monto y nota', () => {
      const { body } = buildNotification(
        [
          buildAlert({
            sourceKind: ReminderKind.STANDALONE,
            amount: '20.50',
            note: 'Llevar cedula',
          }),
        ],
        AppLanguage.EN,
        Currency.USD,
      );
      expect(body).toBe('$20.50 · Llevar cedula');
    });

    it('solo la nota cuando no hay monto', () => {
      const { body } = buildNotification(
        [buildAlert({ note: 'Llevar cedula' })],
        AppLanguage.ES,
        Currency.NIO,
      );
      expect(body).toBe('Llevar cedula');
    });
  });

  describe('data', () => {
    it('de un ligado lleva el sourceUuid para abrir el item', () => {
      const { data } = buildNotification(
        [buildAlert({ kind: ReminderDeliveryKind.DUE_DAY, daysUntil: 0 })],
        AppLanguage.ES,
        Currency.NIO,
      );
      expect(data).toEqual({
        type: 'reminder',
        reminderUuid: 'rem-1',
        occurrenceDate: '2026-10-15',
        kind: 'due_day',
        sourceKind: 'expense',
        sourceUuid: 'exp-1',
      });
    });

    it('de un independiente no lleva sourceUuid', () => {
      const { data } = buildNotification(
        [buildAlert({ sourceKind: ReminderKind.STANDALONE, sourceUuid: null })],
        AppLanguage.ES,
        Currency.NIO,
      );
      expect(data).toEqual({
        type: 'reminder',
        reminderUuid: 'rem-1',
        occurrenceDate: '2026-10-15',
        kind: 'advance',
        sourceKind: 'standalone',
      });
    });
  });

  describe('agrupado', () => {
    const alerts = [
      buildAlert({ reminderId: 1 }),
      buildAlert({ reminderId: 2, sourceKind: ReminderKind.INCOME }),
      buildAlert({ reminderId: 3, sourceKind: ReminderKind.STANDALONE }),
    ];

    it('en es: un solo aviso con el total', () => {
      expect(buildNotification(alerts, AppLanguage.ES, Currency.NIO)).toEqual({
        title: 'Recordatorios',
        body: 'Tienes 3 pagos y recordatorios próximos',
        data: { type: 'reminders' },
      });
    });

    it('en en: un solo aviso con el total', () => {
      expect(buildNotification(alerts, AppLanguage.EN, Currency.NIO)).toEqual({
        title: 'Reminders',
        body: 'You have 3 upcoming payments and reminders',
        data: { type: 'reminders' },
      });
    });
  });
});
