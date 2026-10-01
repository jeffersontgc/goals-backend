import { getErrorClassName, maskToken } from './log-safety.util';

describe('maskToken', () => {
  it('deja ver solo los ultimos 4 caracteres de un push token de Expo', () => {
    const token = 'ExponentPushToken[xXyYzZ1234567890abcd]';

    const masked = maskToken(token);

    expect(masked).toBe('***bcd]');
    expect(masked).not.toContain('xXyYzZ');
    expect(masked).not.toContain('ExponentPushToken');
  });

  it('enmascara entero un token igual o mas corto que lo visible', () => {
    expect(maskToken('abcd')).toBe('***');
    expect(maskToken('')).toBe('***');
  });

  it('acepta otra cantidad de caracteres visibles', () => {
    expect(maskToken('1234567890', 2)).toBe('***90');
  });
});

describe('getErrorClassName', () => {
  it('devuelve la clase del error, nunca su mensaje', () => {
    class TokenExpiredError extends Error {}
    const error = new TokenExpiredError('payload {"email":"ana@gmail.com"}');

    expect(getErrorClassName(error)).toBe('TokenExpiredError');
    expect(getErrorClassName(new TypeError('x'))).toBe('TypeError');
  });

  it('describe por su tipo lo que no es un Error', () => {
    expect(getErrorClassName('ana@gmail.com')).toBe('string');
    expect(getErrorClassName(undefined)).toBe('undefined');
  });
});
