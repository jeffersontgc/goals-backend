import { localDateTimeToInstant } from './local-date-time';

const instantIso = (dateKey: string, time: string, timeZone: string): string =>
  localDateTimeToInstant(dateKey, time, timeZone).toISOString();

describe('localDateTimeToInstant', () => {
  it('Managua es UTC-6 todo el anio', () => {
    expect(instantIso('2026-10-14', '09:00', 'America/Managua')).toBe(
      '2026-10-14T15:00:00.000Z',
    );
    expect(instantIso('2026-01-05', '23:30', 'America/Managua')).toBe(
      '2026-01-06T05:30:00.000Z',
    );
  });

  it('UTC no cambia la hora', () => {
    expect(instantIso('2026-06-01', '00:00', 'UTC')).toBe(
      '2026-06-01T00:00:00.000Z',
    );
  });

  describe('America/New_York alrededor del cambio de hora', () => {
    it('antes del salto de primavera (EST, UTC-5)', () => {
      expect(instantIso('2026-03-07', '09:00', 'America/New_York')).toBe(
        '2026-03-07T14:00:00.000Z',
      );
    });

    it('el dia del salto, antes y despues de las 2:00', () => {
      expect(instantIso('2026-03-08', '01:30', 'America/New_York')).toBe(
        '2026-03-08T06:30:00.000Z',
      );
      expect(instantIso('2026-03-08', '09:00', 'America/New_York')).toBe(
        '2026-03-08T13:00:00.000Z',
      );
    });

    it('despues del salto de primavera (EDT, UTC-4)', () => {
      expect(instantIso('2026-03-09', '09:00', 'America/New_York')).toBe(
        '2026-03-09T13:00:00.000Z',
      );
    });

    it('el dia del cambio de otono, antes y despues de las 2:00', () => {
      expect(instantIso('2026-11-01', '00:30', 'America/New_York')).toBe(
        '2026-11-01T04:30:00.000Z',
      );
      expect(instantIso('2026-11-01', '09:00', 'America/New_York')).toBe(
        '2026-11-01T14:00:00.000Z',
      );
    });
  });

  describe('saltos y repeticiones en cualquier zona', () => {
    it.each([
      ['America/New_York', '2026-03-08', '02:30', '2026-03-08T07:30:00.000Z'],
      ['Europe/Berlin', '2026-03-29', '02:30', '2026-03-29T01:30:00.000Z'],
    ])(
      '%s: %s %s no existe, cae en la hora tras el salto',
      (zone, date, time, expected) => {
        expect(instantIso(date, time, zone)).toBe(expected);
      },
    );

    it.each([
      ['America/New_York', '2026-11-01', '01:30', '2026-11-01T05:30:00.000Z'],
      ['Europe/Berlin', '2026-10-25', '02:30', '2026-10-25T00:30:00.000Z'],
    ])('%s: %s %s se repite, toma la primera', (zone, date, time, expected) => {
      expect(instantIso(date, time, zone)).toBe(expected);
    });

    it('Berlin: horas normales alrededor de los dos cambios', () => {
      expect(instantIso('2026-03-29', '09:00', 'Europe/Berlin')).toBe(
        '2026-03-29T07:00:00.000Z',
      );
      expect(instantIso('2026-10-25', '03:30', 'Europe/Berlin')).toBe(
        '2026-10-25T02:30:00.000Z',
      );
      expect(instantIso('2026-10-25', '09:00', 'Europe/Berlin')).toBe(
        '2026-10-25T08:00:00.000Z',
      );
    });
  });

  it('zona con desfase hacia el este (Asia/Kolkata, UTC+5:30)', () => {
    expect(instantIso('2026-10-14', '09:00', 'Asia/Kolkata')).toBe(
      '2026-10-14T03:30:00.000Z',
    );
  });
});
