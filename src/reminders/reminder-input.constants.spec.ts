import {
  MAX_NOTIFY_TIME,
  NOTIFY_TIME_PATTERN,
} from './reminder-input.constants';

describe('NOTIFY_TIME_PATTERN', () => {
  it.each(['00:00', '09:00', '20:30', '23:00', MAX_NOTIFY_TIME])(
    'acepta %s',
    (time) => {
      expect(NOTIFY_TIME_PATTERN.test(time)).toBe(true);
    },
  );

  it.each(['23:46', '23:59', '24:00', '9:00', '09:60', '09:00:00'])(
    'rechaza %s',
    (time) => {
      expect(NOTIFY_TIME_PATTERN.test(time)).toBe(false);
    },
  );
});
