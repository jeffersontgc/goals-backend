import {
  addDays,
  alertDate,
  clampDayToMonth,
  daysBetween,
  dueAlertKinds,
  linkedOccurrences,
  nextStandaloneOccurrence,
} from './reminder-schedule';
import { ReminderDeliveryKind } from './reminder.enums';

describe('reminder-schedule', () => {
  describe('addDays', () => {
    it('cruza el fin de mes y de ano', () => {
      expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
      expect(addDays('2026-11-02', -3)).toBe('2026-10-30');
    });
  });

  describe('clampDayToMonth', () => {
    it('el 31 cae en el ultimo dia de meses cortos', () => {
      expect(clampDayToMonth('2026-09', 31)).toBe('2026-09-30');
      expect(clampDayToMonth('2026-02', 31)).toBe('2026-02-28');
      expect(clampDayToMonth('2028-02', 30)).toBe('2028-02-29');
      expect(clampDayToMonth('2026-10', 15)).toBe('2026-10-15');
    });
  });

  describe('nextStandaloneOccurrence', () => {
    const base = { doneThrough: null };

    it('once: la fecha, o null si ya paso o esta hecha', () => {
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'once',
          anchorDate: '2026-11-20',
          from: '2026-10-02',
        }),
      ).toBe('2026-11-20');
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'once',
          anchorDate: '2026-09-01',
          from: '2026-10-02',
        }),
      ).toBeNull();
      expect(
        nextStandaloneOccurrence({
          repeat: 'once',
          anchorDate: '2026-11-20',
          from: '2026-10-02',
          doneThrough: '2026-11-20',
        }),
      ).toBeNull();
    });

    it('weekly: mismo dia de la semana, hoy incluido', () => {
      // 2026-10-02 es viernes.
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'weekly',
          anchorDate: '2026-09-04',
          from: '2026-10-02',
        }),
      ).toBe('2026-10-02');
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'weekly',
          anchorDate: '2026-09-04',
          from: '2026-10-03',
        }),
      ).toBe('2026-10-09');
    });

    it('weekly: no antes de la fecha de referencia', () => {
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'weekly',
          anchorDate: '2026-12-04',
          from: '2026-10-02',
        }),
      ).toBe('2026-12-04');
    });

    it('monthly: el 31 en meses cortos y salta lo hecho', () => {
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'monthly',
          anchorDate: '2026-01-31',
          from: '2026-09-15',
        }),
      ).toBe('2026-09-30');
      expect(
        nextStandaloneOccurrence({
          repeat: 'monthly',
          anchorDate: '2026-01-31',
          from: '2026-09-15',
          doneThrough: '2026-09-30',
        }),
      ).toBe('2026-10-31');
    });

    it('yearly: 29 de febrero en ano no bisiesto cae el 28', () => {
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'yearly',
          anchorDate: '2028-02-29',
          from: '2029-01-10',
        }),
      ).toBe('2029-02-28');
      expect(
        nextStandaloneOccurrence({
          ...base,
          repeat: 'yearly',
          anchorDate: '2026-11-20',
          from: '2026-11-21',
        }),
      ).toBe('2027-11-20');
    });
  });

  describe('linkedOccurrences', () => {
    it('este mes y el siguiente, recortando el dia', () => {
      expect(
        linkedOccurrences({
          day: 31,
          activeFrom: '2026-01-01',
          activeTo: null,
          from: '2026-09-29',
          doneThrough: null,
        }),
      ).toEqual(['2026-09-30', '2026-10-31']);
    });

    it('el ultimo dia del mes avisa del dia 1 del siguiente', () => {
      expect(
        linkedOccurrences({
          day: 1,
          activeFrom: '2026-01-01',
          activeTo: null,
          from: '2026-09-30',
          doneThrough: null,
        }),
      ).toEqual(['2026-10-01']);
    });

    it('respeta la vigencia', () => {
      expect(
        linkedOccurrences({
          day: 25,
          activeFrom: '2026-01-01',
          activeTo: '2026-08-31',
          from: '2026-08-20',
          doneThrough: null,
        }),
      ).toEqual(['2026-08-25']);
      expect(
        linkedOccurrences({
          day: 10,
          activeFrom: '2026-11-01',
          activeTo: null,
          from: '2026-10-02',
          doneThrough: null,
        }),
      ).toEqual(['2026-11-10']);
    });
  });

  describe('alertDate', () => {
    it('resta los dias de anticipacion, 0 = el mismo dia', () => {
      expect(alertDate('2026-11-02', 3)).toBe('2026-10-30');
      expect(alertDate('2026-11-02', 0)).toBe('2026-11-02');
      expect(alertDate('2026-11-02', 30)).toBe('2026-10-03');
    });
  });

  describe('daysBetween', () => {
    it('cuenta dias de calendario, tambien al cruzar de mes', () => {
      expect(daysBetween('2026-10-14', '2026-10-15')).toBe(1);
      expect(daysBetween('2026-10-30', '2026-11-02')).toBe(3);
      expect(daysBetween('2026-10-15', '2026-10-15')).toBe(0);
      expect(daysBetween('2026-10-15', '2026-10-14')).toBe(-1);
    });
  });

  describe('dueAlertKinds', () => {
    const base = {
      occurrence: '2026-10-15',
      leadDays: 2,
      hasReachedNotifyTime: true,
      isLinked: false,
    };

    it('el dia de alerta solo avisa pasada la hora', () => {
      expect(
        dueAlertKinds({
          ...base,
          today: '2026-10-13',
          hasReachedNotifyTime: false,
        }),
      ).toEqual([]);
      expect(dueAlertKinds({ ...base, today: '2026-10-13' })).toEqual([
        ReminderDeliveryKind.ADVANCE,
      ]);
    });

    it('despues del dia de alerta se pone al dia, pero solo a la hora de aviso', () => {
      const catchUp = { ...base, today: '2026-10-14' };
      expect(
        dueAlertKinds({ ...catchUp, hasReachedNotifyTime: false }),
      ).toEqual([]);
      expect(dueAlertKinds(catchUp)).toEqual([ReminderDeliveryKind.ADVANCE]);
    });

    it('antes del dia de alerta y despues del vencimiento no avisa', () => {
      expect(dueAlertKinds({ ...base, today: '2026-10-12' })).toEqual([]);
      expect(dueAlertKinds({ ...base, today: '2026-10-16' })).toEqual([]);
    });

    it('un ligado con anticipacion, el dia del vencimiento, da solo due_day pasada la hora', () => {
      const dueDay = { ...base, isLinked: true, today: '2026-10-15' };
      expect(dueAlertKinds(dueDay)).toEqual([ReminderDeliveryKind.DUE_DAY]);
      expect(dueAlertKinds({ ...dueDay, hasReachedNotifyTime: false })).toEqual(
        [],
      );
    });

    it('un ligado sin anticipacion avisa con advance el mismo dia', () => {
      expect(
        dueAlertKinds({
          ...base,
          isLinked: true,
          leadDays: 0,
          today: '2026-10-15',
        }),
      ).toEqual([ReminderDeliveryKind.ADVANCE]);
    });

    it('un independiente nunca da due_day', () => {
      expect(dueAlertKinds({ ...base, today: '2026-10-15' })).toEqual([
        ReminderDeliveryKind.ADVANCE,
      ]);
    });
  });
});
