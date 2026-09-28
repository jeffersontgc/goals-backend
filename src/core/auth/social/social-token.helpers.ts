import { UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';

/** SHA-256 en hex del nonce en crudo, tal como la app lo pasa al proveedor. */
export const hashNonce = (rawNonce: string): string =>
  createHash('sha256').update(rawNonce).digest('hex');

/**
 * Compara el claim `nonce` del token con el SHA-256 del nonce en crudo que
 * mando la app. Sin nonce no hay proteccion contra replay: se rechaza.
 */
export const assertNonceMatches = (
  tokenNonce: unknown,
  rawNonce: string | undefined,
): void => {
  if (!rawNonce || typeof tokenNonce !== 'string') {
    throw new UnauthorizedException('Missing nonce');
  }
  const expected = Buffer.from(hashNonce(rawNonce));
  const received = Buffer.from(tokenNonce);
  if (
    expected.length !== received.length ||
    !timingSafeEqual(expected, received)
  ) {
    throw new UnauthorizedException('Nonce mismatch');
  }
};

/** Lista separada por comas, sin vacios. */
export const parseCsvList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/** Apple manda `email_verified` como booleano o como el string "true". */
export const isTrueClaim = (claim: unknown): boolean =>
  claim === true || claim === 'true';

export const readStringClaim = (claim: unknown): string | undefined =>
  typeof claim === 'string' && claim.length > 0 ? claim : undefined;

/** "Ana Maria Lopez" -> { firstName: 'Ana', lastName: 'Maria Lopez' }. */
export const splitFullName = (
  fullName: string | undefined,
): { firstName?: string; lastName?: string } => {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  return {
    firstName: parts[0],
    lastName: parts.length > 1 ? parts.slice(1).join(' ') : undefined,
  };
};
