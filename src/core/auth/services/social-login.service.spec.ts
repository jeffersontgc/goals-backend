import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';

import { RefreshToken } from '@/core/auth/entities/refresh-token.entity';
import { AuthProvider } from '@/core/auth/enums/auth-provider.enum';
import { AuthService } from '@/core/auth/services/auth.service';
import { SocialLoginService } from '@/core/auth/services/social-login.service';
import { SOCIAL_TOKEN_VERIFIERS } from '@/core/auth/social/social-auth.constants';
import {
  SocialProfile,
  SocialTokenInput,
  SocialTokenVerifier,
} from '@/core/auth/social/social-token-verifier';
import {
  LegalConsentSource,
  LegalPlatform,
} from '@/core/legal/enums/legal.enums';
import { LegalConsentRepository } from '@/core/legal/legal-consent.repository';
import { LegalConsentService } from '@/core/legal/legal-consent.service';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { User } from '@/core/users/entities/user.entity';
import { UsersService } from '@/core/users/users.service';

// bcrypt real, pero espiado: permite ver la contrasena en claro que se hashea.
jest.mock('bcrypt', () => {
  const actual = jest.requireActual<typeof import('bcrypt')>('bcrypt');
  return {
    ...actual,
    hash: jest.fn((data: string, rounds: number) => actual.hash(data, rounds)),
  };
});

const LEGAL_VERSION = '2026-10-01';
/** Lo que manda la app en un alta social: las versiones vigentes aceptadas. */
const CURRENT_LEGAL = {
  acceptedTermsVersion: LEGAL_VERSION,
  acceptedPrivacyVersion: LEGAL_VERSION,
};

type VerifyFn = (input: SocialTokenInput) => Promise<SocialProfile>;

const buildVerifier = (
  provider: AuthProvider,
  isEnabled: boolean,
): SocialTokenVerifier & {
  verify: jest.Mock<ReturnType<VerifyFn>, Parameters<VerifyFn>>;
} => ({
  provider,
  isEnabled: () => isEnabled,
  verify: jest.fn<ReturnType<VerifyFn>, Parameters<VerifyFn>>(),
});

describe('SocialLoginService', () => {
  let service: SocialLoginService;

  const googleVerifier = buildVerifier(AuthProvider.GOOGLE, true);
  const appleVerifier = buildVerifier(AuthProvider.APPLE, false);

  const txUserRepo = {
    create: jest.fn((entity: Partial<User>) => entity),
    save: jest.fn(async (entity: Partial<User>) => ({ ...entity, id: 7 })),
  };
  const transactionManager = {
    getRepository: () => txUserRepo,
  } as unknown as EntityManager;
  const dataSource = {
    transaction: jest.fn(
      async <T>(work: (manager: EntityManager) => Promise<T>) =>
        work(transactionManager),
    ),
  };
  const usersService = { findByEmail: jest.fn(), findByUuid: jest.fn() };
  const usersConfigService = { createDefault: jest.fn() };
  const refreshRepo = {
    save: jest.fn(),
    create: jest.fn((entity: Partial<RefreshToken>) => entity),
  };
  const envMap: Record<string, string | number> = {
    JWT_ACCESS_SECRET: 'access-secret',
    JWT_ACCESS_TTL: '15m',
    JWT_REFRESH_SECRET: 'refresh-secret',
    JWT_REFRESH_TTL: '30d',
    BCRYPT_ROUNDS: 4,
    LEGAL_TERMS_VERSION: LEGAL_VERSION,
    LEGAL_PRIVACY_VERSION: LEGAL_VERSION,
  };
  const legalRepo = {
    insertMany: jest.fn(),
    findLatestByUser: jest.fn(),
    deleteAllByUser: jest.fn(),
  };
  const config = { get: jest.fn((key: string) => envMap[key]) };
  const jwt = { signAsync: jest.fn(async () => 'signed.jwt.token') };

  const hashMock = bcrypt.hash as unknown as jest.Mock<
    Promise<string>,
    [string, number]
  >;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        SocialLoginService,
        AuthService,
        {
          provide: SOCIAL_TOKEN_VERIFIERS,
          useValue: [googleVerifier, appleVerifier],
        },
        { provide: UsersService, useValue: usersService },
        { provide: UsersConfigService, useValue: usersConfigService },
        LegalConsentService,
        { provide: LegalConsentRepository, useValue: legalRepo },
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(RefreshToken), useValue: refreshRepo },
        { provide: getRepositoryToken(User), useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(SocialLoginService);
    jest.clearAllMocks();
  });

  it('entra con el usuario existente de ese correo, sin crear nada', async () => {
    const existing = { id: 3, uuid: 'existing-uuid', email: 'ana@test.com' };
    googleVerifier.verify.mockResolvedValue({ email: '  Ana@Test.com ' });
    usersService.findByEmail.mockResolvedValue(existing);

    const payload = await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
    });

    expect(usersService.findByEmail).toHaveBeenCalledWith('ana@test.com');
    expect(payload.user).toBe(existing);
    expect(payload.accessToken).toBe('signed.jwt.token');
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(txUserRepo.save).not.toHaveBeenCalled();
    expect(usersConfigService.createDefault).not.toHaveBeenCalled();
    expect(legalRepo.insertMany).not.toHaveBeenCalled();
  });

  it('un usuario existente entra aunque mande versiones viejas: se ignoran', async () => {
    const existing = { id: 3, uuid: 'existing-uuid', email: 'ana@test.com' };
    googleVerifier.verify.mockResolvedValue({ email: 'ana@test.com' });
    usersService.findByEmail.mockResolvedValue(existing);

    const payload = await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      acceptedTermsVersion: '2020-01-01',
      acceptedPrivacyVersion: '2020-01-01',
    });

    expect(payload.user).toBe(existing);
    expect(legalRepo.insertMany).not.toHaveBeenCalled();
  });

  it('un alta social escribe la evidencia SOCIAL_SIGNUP, con su plataforma, en la transaccion del alta', async () => {
    googleVerifier.verify.mockResolvedValue({ email: 'nuevo@test.com' });
    usersService.findByEmail.mockResolvedValue(null);

    await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      ...CURRENT_LEGAL,
      platform: LegalPlatform.ANDROID,
    });

    expect(legalRepo.insertMany).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          userId: 7,
          document: 'TERMS',
          version: LEGAL_VERSION,
          source: LegalConsentSource.SOCIAL_SIGNUP,
          platform: LegalPlatform.ANDROID,
        }),
        expect.objectContaining({
          userId: 7,
          document: 'PRIVACY',
          version: LEGAL_VERSION,
          source: LegalConsentSource.SOCIAL_SIGNUP,
          platform: LegalPlatform.ANDROID,
        }),
      ],
      transactionManager,
    );
  });

  it.each([
    ['sin ninguna version', {}],
    ['sin la de privacidad', { acceptedTermsVersion: LEGAL_VERSION }],
    ['sin la de terminos', { acceptedPrivacyVersion: LEGAL_VERSION }],
  ])(
    'un alta social %s falla con LEGAL_CONSENT_REQUIRED y no crea nada',
    async (_label, consent) => {
      googleVerifier.verify.mockResolvedValue({ email: 'nuevo@test.com' });
      usersService.findByEmail.mockResolvedValue(null);

      const attempt = service.socialLogin({
        provider: AuthProvider.GOOGLE,
        token: 'google-id-token',
        ...consent,
      });

      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await attempt.catch((error: BadRequestException) => {
        expect(error.getResponse()).toEqual(
          expect.objectContaining({ code: 'LEGAL_CONSENT_REQUIRED' }),
        );
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(legalRepo.insertMany).not.toHaveBeenCalled();
    },
  );

  it('un alta social con versiones viejas falla con LEGAL_VERSION_MISMATCH y no crea nada', async () => {
    googleVerifier.verify.mockResolvedValue({ email: 'nuevo@test.com' });
    usersService.findByEmail.mockResolvedValue(null);

    const attempt = service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      acceptedTermsVersion: LEGAL_VERSION,
      acceptedPrivacyVersion: '2025-01-01',
    });

    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await attempt.catch((error: BadRequestException) => {
      expect(error.getResponse()).toEqual(
        expect.objectContaining({ code: 'LEGAL_VERSION_MISMATCH' }),
      );
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('crea la cuenta por el camino de register con hasPassword = false y contrasena aleatoria', async () => {
    googleVerifier.verify.mockResolvedValue({
      email: 'Nuevo@Test.com',
      firstName: 'Nuevo',
      lastName: 'Usuario',
    });
    usersService.findByEmail.mockResolvedValue(null);

    const first = await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      timezone: 'America/Guatemala',
      ...CURRENT_LEGAL,
    });
    await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      ...CURRENT_LEGAL,
    });

    expect(first.user.email).toBe('nuevo@test.com');
    expect(dataSource.transaction).toHaveBeenCalledTimes(2);
    // Mismo alta que register: usuario + config por defecto en la transaccion.
    expect(usersConfigService.createDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7, email: 'nuevo@test.com' }),
      transactionManager,
    );
    const created = txUserRepo.create.mock.calls[0][0];
    expect(created).toEqual(
      expect.objectContaining({
        email: 'nuevo@test.com',
        hasPassword: false,
        firstName: 'Nuevo',
        lastName: 'Usuario',
        currency: 'USD',
        timezone: 'America/Guatemala',
      }),
    );

    // Contrasena aleatoria: 16 bytes en hex, distinta en cada alta, y lo que
    // se guarda es su hash bcrypt. (Las otras llamadas a hash son del refresh
    // token que emite issueTokens.)
    const passwordPlains = hashMock.mock.calls
      .map(([plain]) => plain)
      .filter((plain) => plain !== 'signed.jwt.token');
    expect(passwordPlains).toHaveLength(2);
    const [firstPlain, secondPlain] = passwordPlains;
    expect(firstPlain).toMatch(/^[0-9a-f]{32}$/);
    expect(secondPlain).toMatch(/^[0-9a-f]{32}$/);
    expect(firstPlain).not.toBe(secondPlain);
    expect(created.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare(firstPlain, created.passwordHash ?? '')).toBe(
      true,
    );
  });

  it('usa el nombre que manda la app cuando el proveedor no lo da', async () => {
    googleVerifier.verify.mockResolvedValue({ email: 'sin-nombre@test.com' });
    usersService.findByEmail.mockResolvedValue(null);

    await service.socialLogin({
      provider: AuthProvider.GOOGLE,
      token: 'google-id-token',
      firstName: 'Desde',
      lastName: 'App',
      ...CURRENT_LEGAL,
    });

    expect(txUserRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: 'Desde', lastName: 'App' }),
    );
  });

  it('rechaza con Unauthorized si el proveedor no da correo', async () => {
    googleVerifier.verify.mockResolvedValue({ email: null });

    await expect(
      service.socialLogin({
        provider: AuthProvider.GOOGLE,
        token: 'google-id-token',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(usersService.findByEmail).not.toHaveBeenCalled();
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rechaza con Unauthorized si el proveedor esta deshabilitado', async () => {
    await expect(
      service.socialLogin({
        provider: AuthProvider.APPLE,
        token: 'apple-identity-token',
        nonce: 'raw-nonce',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(appleVerifier.verify).not.toHaveBeenCalled();
    expect(usersService.findByEmail).not.toHaveBeenCalled();
  });

  it('rechaza con Unauthorized un proveedor sin verificador registrado', async () => {
    await expect(
      service.socialLogin({
        provider: AuthProvider.MICROSOFT,
        token: 'microsoft-id-token',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('propaga el Unauthorized del verificador sin tocar usuarios', async () => {
    googleVerifier.verify.mockRejectedValue(
      new UnauthorizedException('Invalid social token'),
    );

    await expect(
      service.socialLogin({
        provider: AuthProvider.GOOGLE,
        token: 'forged-token',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(usersService.findByEmail).not.toHaveBeenCalled();
  });
});
