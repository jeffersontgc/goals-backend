import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import { CertificateFormat } from 'google-auth-library/build/src/auth/oauth2client';
import {
  CryptoKey,
  JWTPayload,
  JWTVerifyGetKey,
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  exportSPKI,
  generateKeyPair,
} from 'jose';

import {
  APPLE_ISSUER,
  APPLE_JWKS,
  FACEBOOK_ISSUER,
  FACEBOOK_JWKS,
  GOOGLE_OAUTH_CLIENT,
  MICROSOFT_CONSUMERS_TENANT_ID,
  MICROSOFT_ISSUER,
  MICROSOFT_JWKS,
} from '../social-auth.constants';
import { hashNonce } from '../social-token.helpers';
import { AppleTokenVerifier } from './apple-token.verifier';
import { FacebookTokenVerifier } from './facebook-token.verifier';
import { GoogleTokenVerifier } from './google-token.verifier';
import { MicrosoftTokenVerifier } from './microsoft-token.verifier';

/**
 * Todo con claves generadas aqui por jose: ninguna prueba sale a la red. Los
 * JWKS remotos se sustituyen por un JWKS local con la clave publica.
 */

const KEY_ID = 'test-key';
const GOOGLE_CLIENT_ID = 'google-client-id.apps.googleusercontent.com';
const APPLE_BUNDLE_ID = 'com.goalspay.app';
const MICROSOFT_CLIENT_ID = '11111111-2222-3333-4444-555555555555';
const FACEBOOK_APP_ID = '1234567890';
const FACEBOOK_APP_SECRET = 'facebook-app-secret';
const RAW_NONCE = 'raw-nonce-from-the-app';
// Un tenant de organizacion cualquiera: su emisor no es el de consumers.
const ORGANIZATION_TENANT_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

interface SigningKeys {
  privateKey: CryptoKey;
  publicJwks: JWTVerifyGetKey;
  publicPem: string;
}

const generateSigningKeys = async (): Promise<SigningKeys> => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', {
    extractable: true,
  });
  const publicJwk = await exportJWK(publicKey);
  return {
    privateKey,
    publicJwks: createLocalJWKSet({
      keys: [{ ...publicJwk, kid: KEY_ID, alg: 'RS256', use: 'sig' }],
    }),
    publicPem: await exportSPKI(publicKey),
  };
};

const signToken = (
  privateKey: CryptoKey,
  claims: JWTPayload & { iss: string; aud: string },
): Promise<string> =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: KEY_ID, typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .setSubject('provider-user-id')
    .sign(privateKey);

const buildConfig = (values: Record<string, string>) => ({
  get: (key: string) => values[key],
});

describe('verificadores de token social', () => {
  let keys: SigningKeys;

  beforeAll(async () => {
    keys = await generateSigningKeys();
  });

  describe('GoogleTokenVerifier', () => {
    let verifier: GoogleTokenVerifier;

    beforeEach(async () => {
      const client = new OAuth2Client();
      // Sustituye la descarga de los certificados de Google por la clave local.
      jest.spyOn(client, 'getFederatedSignonCertsAsync').mockResolvedValue({
        certs: { [KEY_ID]: keys.publicPem },
        format: CertificateFormat.PEM,
      });
      const moduleRef = await Test.createTestingModule({
        providers: [
          GoogleTokenVerifier,
          {
            provide: ConfigService,
            useValue: buildConfig({
              GOOGLE_CLIENT_IDS: `other-client-id, ${GOOGLE_CLIENT_ID}`,
            }),
          },
          { provide: GOOGLE_OAUTH_CLIENT, useValue: client },
        ],
      }).compile();
      verifier = moduleRef.get(GoogleTokenVerifier);
    });

    it('acepta un token valido y devuelve correo y nombre', async () => {
      const token = await signToken(keys.privateKey, {
        iss: 'https://accounts.google.com',
        aud: GOOGLE_CLIENT_ID,
        email: 'ana@gmail.com',
        email_verified: true,
        given_name: 'Ana',
        family_name: 'Lopez',
      });

      await expect(verifier.verify({ token })).resolves.toEqual({
        email: 'ana@gmail.com',
        firstName: 'Ana',
        lastName: 'Lopez',
      });
    });

    it('rechaza email_verified = false', async () => {
      const token = await signToken(keys.privateKey, {
        iss: 'https://accounts.google.com',
        aud: GOOGLE_CLIENT_ID,
        email: 'ana@gmail.com',
        email_verified: false,
      });

      await expect(verifier.verify({ token })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rechaza un token emitido para otra audiencia', async () => {
      const token = await signToken(keys.privateKey, {
        iss: 'https://accounts.google.com',
        aud: 'someone-else.apps.googleusercontent.com',
        email: 'ana@gmail.com',
        email_verified: true,
      });

      await expect(verifier.verify({ token })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('al rechazar un token vencido loguea un mensaje fijo y la clase del error, nunca el payload', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      // Vencido hace una hora: google-auth-library arma el mensaje del error
      // con JSON.stringify(payload).
      const nowSeconds = Math.floor(Date.now() / 1000);
      const expiredToken = await new SignJWT({
        iss: 'https://accounts.google.com',
        aud: GOOGLE_CLIENT_ID,
        email: 'ana.secreta@gmail.com',
        email_verified: true,
        given_name: 'Ana',
      })
        .setProtectedHeader({ alg: 'RS256', kid: KEY_ID, typ: 'JWT' })
        .setIssuedAt(nowSeconds - 7200)
        .setExpirationTime(nowSeconds - 3600)
        .setSubject('google-sub-123')
        .sign(keys.privateKey);

      await expect(
        verifier.verify({ token: expiredToken }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = String(warnSpy.mock.calls[0][0]);
      expect(logged).toBe('token de Google rechazado (Error)');
      for (const secret of ['ana.secreta@gmail.com', 'Ana', 'google-sub-123']) {
        expect(logged).not.toContain(secret);
      }
      warnSpy.mockRestore();
    });

    it('esta deshabilitado sin GOOGLE_CLIENT_IDS', async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          GoogleTokenVerifier,
          { provide: ConfigService, useValue: buildConfig({}) },
          { provide: GOOGLE_OAUTH_CLIENT, useValue: new OAuth2Client() },
        ],
      }).compile();

      expect(moduleRef.get(GoogleTokenVerifier).isEnabled()).toBe(false);
    });
  });

  describe('AppleTokenVerifier', () => {
    let verifier: AppleTokenVerifier;

    beforeEach(async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          AppleTokenVerifier,
          {
            provide: ConfigService,
            useValue: buildConfig({ APPLE_BUNDLE_ID }),
          },
          { provide: APPLE_JWKS, useValue: keys.publicJwks },
        ],
      }).compile();
      verifier = moduleRef.get(AppleTokenVerifier);
    });

    it('acepta el token cuyo nonce es el SHA-256 del nonce en crudo', async () => {
      const token = await signToken(keys.privateKey, {
        iss: APPLE_ISSUER,
        aud: APPLE_BUNDLE_ID,
        email: 'abc123@privaterelay.appleid.com',
        email_verified: 'true',
        nonce: hashNonce(RAW_NONCE),
      });

      await expect(
        verifier.verify({ token, nonce: RAW_NONCE }),
      ).resolves.toEqual({ email: 'abc123@privaterelay.appleid.com' });
    });

    it('rechaza un nonce que no coincide', async () => {
      const token = await signToken(keys.privateKey, {
        iss: APPLE_ISSUER,
        aud: APPLE_BUNDLE_ID,
        email: 'ana@icloud.com',
        email_verified: true,
        nonce: hashNonce('otro-nonce'),
      });

      await expect(
        verifier.verify({ token, nonce: RAW_NONCE }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rechaza el token si la app no manda nonce', async () => {
      const token = await signToken(keys.privateKey, {
        iss: APPLE_ISSUER,
        aud: APPLE_BUNDLE_ID,
        email: 'ana@icloud.com',
        email_verified: true,
        nonce: hashNonce(RAW_NONCE),
      });

      await expect(verifier.verify({ token })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('no devuelve correo si Apple no lo marca como verificado', async () => {
      const token = await signToken(keys.privateKey, {
        iss: APPLE_ISSUER,
        aud: APPLE_BUNDLE_ID,
        email: 'ana@icloud.com',
        email_verified: 'false',
        nonce: hashNonce(RAW_NONCE),
      });

      await expect(
        verifier.verify({ token, nonce: RAW_NONCE }),
      ).resolves.toEqual({ email: null });
    });
  });

  describe('MicrosoftTokenVerifier', () => {
    let verifier: MicrosoftTokenVerifier;

    beforeEach(async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          MicrosoftTokenVerifier,
          {
            provide: ConfigService,
            useValue: buildConfig({ MICROSOFT_CLIENT_ID }),
          },
          { provide: MICROSOFT_JWKS, useValue: keys.publicJwks },
        ],
      }).compile();
      verifier = moduleRef.get(MicrosoftTokenVerifier);
    });

    it('acepta una cuenta personal y separa el nombre', async () => {
      const token = await signToken(keys.privateKey, {
        iss: MICROSOFT_ISSUER,
        aud: MICROSOFT_CLIENT_ID,
        tid: MICROSOFT_CONSUMERS_TENANT_ID,
        email: 'ana@outlook.com',
        name: 'Ana Maria Lopez',
      });

      await expect(verifier.verify({ token })).resolves.toEqual({
        email: 'ana@outlook.com',
        firstName: 'Ana',
        lastName: 'Maria Lopez',
      });
    });

    it('rechaza un token con otra audiencia', async () => {
      const token = await signToken(keys.privateKey, {
        iss: MICROSOFT_ISSUER,
        aud: 'another-app-client-id',
        tid: MICROSOFT_CONSUMERS_TENANT_ID,
        email: 'ana@outlook.com',
      });

      await expect(verifier.verify({ token })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rechaza el emisor de un tenant de organizacion (no consumers)', async () => {
      const token = await signToken(keys.privateKey, {
        iss: `https://login.microsoftonline.com/${ORGANIZATION_TENANT_ID}/v2.0`,
        aud: MICROSOFT_CLIENT_ID,
        tid: ORGANIZATION_TENANT_ID,
        email: 'ceo@victim-company.com',
      });

      await expect(verifier.verify({ token })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('FacebookTokenVerifier', () => {
    let verifier: FacebookTokenVerifier;

    beforeEach(async () => {
      const moduleRef = await Test.createTestingModule({
        providers: [
          FacebookTokenVerifier,
          {
            provide: ConfigService,
            useValue: buildConfig({ FACEBOOK_APP_ID, FACEBOOK_APP_SECRET }),
          },
          { provide: FACEBOOK_JWKS, useValue: keys.publicJwks },
        ],
      }).compile();
      verifier = moduleRef.get(FacebookTokenVerifier);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('acepta un JWT de Limited Login valido', async () => {
      const token = await signToken(keys.privateKey, {
        iss: FACEBOOK_ISSUER,
        aud: FACEBOOK_APP_ID,
        email: 'ana@example.com',
        given_name: 'Ana',
        family_name: 'Lopez',
        nonce: hashNonce(RAW_NONCE),
      });

      await expect(
        verifier.verify({ token, nonce: RAW_NONCE }),
      ).resolves.toEqual({
        email: 'ana@example.com',
        firstName: 'Ana',
        lastName: 'Lopez',
      });
    });

    it('rechaza un JWT con otra audiencia', async () => {
      const token = await signToken(keys.privateKey, {
        iss: FACEBOOK_ISSUER,
        aud: 'another-facebook-app',
        email: 'ana@example.com',
        nonce: hashNonce(RAW_NONCE),
      });

      await expect(
        verifier.verify({ token, nonce: RAW_NONCE }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rechaza un access token valido pero emitido para otra app', async () => {
      const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            data: { is_valid: true, app_id: 'another-app', user_id: '42' },
          }),
          { status: 200 },
        ),
      );

      await expect(
        verifier.verify({ token: 'EAAopaqueaccesstoken' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      // No llega a pedir /me.
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('acepta un access token de esta app y lee /me', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              data: { is_valid: true, app_id: FACEBOOK_APP_ID, user_id: '42' },
            }),
            { status: 200 },
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: '42',
              email: 'ana@example.com',
              first_name: 'Ana',
              last_name: 'Lopez',
            }),
            { status: 200 },
          ),
        );

      await expect(
        verifier.verify({ token: 'EAAopaqueaccesstoken' }),
      ).resolves.toEqual({
        email: 'ana@example.com',
        firstName: 'Ana',
        lastName: 'Lopez',
      });
    });
  });
});
