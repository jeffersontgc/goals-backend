import { Logger, UnauthorizedException } from '@nestjs/common';
import { JWTPayload, JWTVerifyGetKey, errors, jwtVerify } from 'jose';

import { JWT_ALGORITHMS } from './social-auth.constants';

interface ProviderJwtExpectations {
  issuer: string;
  audience: string;
}

/**
 * Verifica firma, `exp`, emisor y audiencia de un id_token. Cualquier fallo es
 * Unauthorized: el motivo va al log, no al cliente.
 */
export const verifyProviderJwt = async (
  token: string,
  keys: JWTVerifyGetKey,
  expectations: ProviderJwtExpectations,
  logger: Logger,
): Promise<JWTPayload> => {
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: expectations.issuer,
      audience: expectations.audience,
      algorithms: JWT_ALGORITHMS,
    });
    return payload;
  } catch (error) {
    const reason =
      error instanceof errors.JOSEError ? error.code : String(error);
    logger.warn(`token rechazado: ${reason}`);
    throw new UnauthorizedException('Invalid social token');
  }
};
