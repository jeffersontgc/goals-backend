import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';

import { Currency } from '@/common/enums';
import { RefreshToken } from '@/core/auth/entities/refresh-token.entity';
import {
  AuthService,
  RefreshReusedError,
} from '@/core/auth/services/auth.service';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { User } from '@/core/users/entities/user.entity';
import { UsersService } from '@/core/users/users.service';

describe('AuthService', () => {
  let svc: AuthService;

  const refreshRepo = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    create: jest.fn((x) => x),
  };
  const usersRepo = {
    findOne: jest.fn(),
    update: jest.fn(),
  };

  const txUserRepo = {
    create: jest.fn((x) => x),
    save: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(async (cb: any) =>
      cb({
        getRepository: () => txUserRepo,
      }),
    ),
  };

  const usersService = {
    findByEmail: jest.fn(),
    findByUuid: jest.fn(),
  };
  const usersConfigService = { createDefault: jest.fn() };

  const envMap: Record<string, string | number> = {
    JWT_ACCESS_SECRET: 'access-secret',
    JWT_ACCESS_TTL: '15m',
    JWT_REFRESH_SECRET: 'refresh-secret',
    JWT_REFRESH_TTL: '30d',
    BCRYPT_ROUNDS: 4,
  };
  const config = { get: jest.fn((k: string) => envMap[k]) };
  const jwt = {
    signAsync: jest.fn(async () => 'signed.jwt.token'),
    verifyAsync: jest.fn(),
  };

  beforeEach(async () => {
    const mod = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersService },
        { provide: UsersConfigService, useValue: usersConfigService },
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
        { provide: DataSource, useValue: dataSource },
        { provide: getRepositoryToken(RefreshToken), useValue: refreshRepo },
        { provide: getRepositoryToken(User), useValue: usersRepo },
      ],
    }).compile();
    svc = mod.get(AuthService);
    jest.clearAllMocks();
  });

  it('register creates user, default config, and returns AuthPayload', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    txUserRepo.save.mockImplementation(async (entity: User) => ({
      ...entity,
      id: 1,
    }));

    const out = await svc.register({
      email: 'a@b.c',
      password: '12345678',
      firstName: 'A',
    } as any);

    expect(usersService.findByEmail).toHaveBeenCalledWith('a@b.c');
    // register() pasa el EntityManager de la transaccion como segundo
    // argumento (db-use-transactions: createDefault debe escribir dentro de la
    // misma transaccion que crea el usuario, no fuera de ella).
    expect(usersConfigService.createDefault).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        email: 'a@b.c',
        uuid: expect.any(String),
      }),
      expect.anything(),
    );
    expect(out.accessToken).toBe('signed.jwt.token');
    expect(out.refreshToken).toBe('signed.jwt.token');
    expect(out.user.email).toBe('a@b.c');
    expect(txUserRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ hasPassword: true }),
    );
    expect(refreshRepo.save).toHaveBeenCalledTimes(1);
  });

  it('guarda la zona horaria recibida en el registro', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    txUserRepo.save.mockImplementation(async (entity: User) => ({
      ...entity,
      id: 1,
    }));

    await svc.register({
      email: 'zona@test.com',
      password: 'password123',
      firstName: 'Zona',
      lastName: '',
      currency: Currency.USD,
      timezone: 'America/Guatemala',
    });

    expect(txUserRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ timezone: 'America/Guatemala' }),
    );
  });

  it('usa UTC cuando el registro no trae zona horaria', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    txUserRepo.save.mockImplementation(async (entity: User) => ({
      ...entity,
      id: 1,
    }));

    await svc.register({
      email: 'sinzona@test.com',
      password: 'password123',
      firstName: 'Sin',
      lastName: '',
      currency: Currency.USD,
    });

    expect(txUserRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ timezone: 'UTC' }),
    );
  });

  it('refreshToken detects reuse and revokes all live tokens', async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: 'user-uuid', jti: 'j1' });
    refreshRepo.findOne.mockResolvedValueOnce({
      id: 5,
      userId: 1,
      jti: 'j1',
      hash: 'h',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 10000),
    });

    await expect(svc.refreshToken('stolen.token')).rejects.toBeInstanceOf(
      RefreshReusedError,
    );
    expect(refreshRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1 }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
  });

  describe('logout / changePassword', () => {
    // AuthService.logout() y .changePassword() reciben el uuid del usuario
    // (no la entidad completa, a diferencia del bloque original del plan) y
    // resuelven al usuario con UsersService.findByUuid.
    const passwordHash = bcrypt.hashSync('password123', 4);
    const user = {
      id: 1,
      uuid: 'user-uuid-1',
      passwordHash,
      hasPassword: true,
    } as User;

    it('logout devuelve ok', async () => {
      usersService.findByUuid.mockResolvedValue(user);

      const result = await svc.logout(user.uuid);

      expect(result.status).toBe('ok');
    });

    it('logout devuelve ok aunque el usuario ya no exista', async () => {
      usersService.findByUuid.mockResolvedValue(null);

      const result = await svc.logout('unknown-uuid');

      expect(result.status).toBe('ok');
    });

    it('changePassword devuelve ok', async () => {
      usersService.findByUuid.mockResolvedValue(user);

      const result = await svc.changePassword(user.uuid, {
        currentPassword: 'password123',
        newPassword: 'password456',
      });

      expect(result.status).toBe('ok');
      expect(usersRepo.update).toHaveBeenCalledWith(
        { uuid: user.uuid },
        expect.objectContaining({ passwordHash: expect.any(String) }),
      );
    });

    it('changePassword crea la contrasena sin pedir la actual si hasPassword = false', async () => {
      const socialUser = { ...user, hasPassword: false } as User;
      usersService.findByUuid.mockResolvedValue(socialUser);

      const result = await svc.changePassword(socialUser.uuid, {
        newPassword: 'password456',
      });

      expect(result.status).toBe('ok');
      const [, changes] = usersRepo.update.mock.calls[0] as [
        unknown,
        { passwordHash: string; hasPassword: boolean },
      ];
      expect(changes.hasPassword).toBe(true);
      expect(await bcrypt.compare('password456', changes.passwordHash)).toBe(
        true,
      );
      // Revoca las sesiones como cualquier cambio de contrasena.
      expect(refreshRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ userId: socialUser.id }),
        expect.objectContaining({ revokedAt: expect.any(Date) }),
      );
    });

    it('changePassword exige la contrasena actual si hasPassword = true', async () => {
      usersService.findByUuid.mockResolvedValue(user);

      await expect(
        svc.changePassword(user.uuid, { newPassword: 'password456' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(usersRepo.update).not.toHaveBeenCalled();
    });

    it('changePassword rechaza una contrasena actual incorrecta', async () => {
      usersService.findByUuid.mockResolvedValue(user);

      await expect(
        svc.changePassword(user.uuid, {
          currentPassword: 'wrong-password',
          newPassword: 'password456',
        }),
      ).rejects.toThrow(new BadRequestException('Current password incorrect'));
      expect(usersRepo.update).not.toHaveBeenCalled();
    });
  });
});
