import {
  currentDateKey,
  currentDayInZone,
  currentHourInZone,
  currentMonthKey,
  isActiveInMonth,
  isDateKey,
  isMonthKey,
  monthEnd,
  monthStart,
  nextMonthKey,
  previousMonthKey,
} from './month-window.util';

describe('month-window', () => {
  describe('monthStart', () => {
    it('devuelve el primer dia del mes', () => {
      expect(monthStart('2026-03')).toBe('2026-03-01');
    });
  });

  describe('monthEnd', () => {
    it('resuelve un mes de 31 dias', () => {
      expect(monthEnd('2026-03')).toBe('2026-03-31');
    });

    it('resuelve un mes de 30 dias', () => {
      expect(monthEnd('2026-04')).toBe('2026-04-30');
    });

    it('resuelve febrero en anio no bisiesto', () => {
      expect(monthEnd('2026-02')).toBe('2026-02-28');
    });

    it('resuelve febrero en anio bisiesto', () => {
      expect(monthEnd('2028-02')).toBe('2028-02-29');
    });

    it('resuelve diciembre sin saltar de anio', () => {
      expect(monthEnd('2026-12')).toBe('2026-12-31');
    });
  });

  describe('isMonthKey', () => {
    it.each(['2026-01', '2026-12', '1999-07'])('acepta %s', (value) => {
      expect(isMonthKey(value)).toBe(true);
    });

    it.each([
      '2026-13',
      '2026-00',
      '2026-1',
      '26-01',
      '2026-03-01',
      '',
      'abcd-ef',
    ])('rechaza %s', (value) => {
      expect(isMonthKey(value)).toBe(false);
    });
  });

  describe('isActiveInMonth', () => {
    it('incluye el mes en que empieza', () => {
      expect(isActiveInMonth('2026-03-01', null, '2026-03')).toBe(true);
    });

    it('incluye los meses posteriores cuando no hay baja', () => {
      expect(isActiveInMonth('2026-03-01', null, '2026-09')).toBe(true);
    });

    it('excluye los meses anteriores al inicio', () => {
      expect(isActiveInMonth('2026-03-01', null, '2026-02')).toBe(false);
    });

    it('incluye el mes de la baja', () => {
      expect(isActiveInMonth('2026-03-01', '2026-06-30', '2026-06')).toBe(true);
    });

    it('excluye los meses posteriores a la baja', () => {
      expect(isActiveInMonth('2026-03-01', '2026-06-30', '2026-07')).toBe(
        false,
      );
    });

    it('incluye un mes que la ventana solapa solo en parte', () => {
      expect(isActiveInMonth('2026-03-15', '2026-03-20', '2026-03')).toBe(true);
    });
  });

  describe('currentMonthKey', () => {
    it('usa la zona horaria para decidir el mes', () => {
      // 2026-04-01T02:00Z sigue siendo marzo en Guatemala (UTC-6)
      const instant = new Date('2026-04-01T02:00:00Z');
      expect(currentMonthKey('America/Guatemala', instant)).toBe('2026-03');
      expect(currentMonthKey('UTC', instant)).toBe('2026-04');
    });
  });

  describe('currentHourInZone', () => {
    it('devuelve la hora local en formato 0-23', () => {
      const instant = new Date('2026-04-01T02:00:00Z');
      expect(currentHourInZone('America/Guatemala', instant)).toBe(20);
      expect(currentHourInZone('UTC', instant)).toBe(2);
    });

    it('devuelve 0 a medianoche local, no 24', () => {
      const instant = new Date('2026-04-01T00:00:00Z');
      expect(currentHourInZone('UTC', instant)).toBe(0);
    });
  });

  describe('currentDayInZone', () => {
    it('devuelve el dia del mes local', () => {
      const instant = new Date('2026-04-01T02:00:00Z');
      expect(currentDayInZone('America/Guatemala', instant)).toBe(31);
      expect(currentDayInZone('UTC', instant)).toBe(1);
    });
  });

  describe('previousMonthKey', () => {
    it('resta un mes', () => {
      expect(previousMonthKey('2026-03')).toBe('2026-02');
    });

    it('salta de anio en enero', () => {
      expect(previousMonthKey('2026-01')).toBe('2025-12');
    });
  });

  describe('nextMonthKey', () => {
    it('suma un mes', () => {
      expect(nextMonthKey('2026-03')).toBe('2026-04');
    });

    it('salta de anio en diciembre', () => {
      expect(nextMonthKey('2026-12')).toBe('2027-01');
    });
  });
  describe('isDateKey', () => {
    it('acepta un dia real', () => {
      expect(isDateKey('2026-02-28')).toBe(true);
      expect(isDateKey('2028-02-29')).toBe(true);
    });

    it('rechaza un dia que no existe o una forma distinta', () => {
      expect(isDateKey('2026-02-29')).toBe(false);
      expect(isDateKey('2026-04-31')).toBe(false);
      expect(isDateKey('2026-13-01')).toBe(false);
      expect(isDateKey('2026-01-01T00:00:00Z')).toBe(false);
    });
  });

  describe('currentDateKey', () => {
    it('devuelve el dia local, no el de UTC', () => {
      const instant = new Date('2026-04-01T02:00:00Z');
      expect(currentDateKey('America/Guatemala', instant)).toBe('2026-03-31');
      expect(currentDateKey('UTC', instant)).toBe('2026-04-01');
    });
  });
});
