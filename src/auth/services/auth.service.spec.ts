import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

import { RefreshToken } from "@/auth/entities/refresh-token.entity";
import { AuthService, RefreshReusedError } from "@/auth/services/auth.service";
import { UsersConfigService } from "@/users-config/users-config.service";
import { User } from "@/users/entities/user.entity";
import { UsersService } from "@/users/users.service";

describe("AuthService", () => {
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
    JWT_ACCESS_SECRET: "access-secret",
    JWT_ACCESS_TTL: "15m",
    JWT_REFRESH_SECRET: "refresh-secret",
    JWT_REFRESH_TTL: "30d",
    BCRYPT_ROUNDS: 4,
  };
  const config = { get: jest.fn((k: string) => envMap[k]) };
  const jwt = { signAsync: jest.fn(async () => "signed.jwt.token"), verifyAsync: jest.fn() };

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

  it("register creates user, default config, and returns AuthPayload", async () => {
    usersService.findByEmail.mockResolvedValue(null);
    txUserRepo.save.mockImplementation(async (entity: User) => ({ ...entity, id: 1 }));

    const out = await svc.register({
      email: "a@b.c",
      password: "12345678",
      firstName: "A",
    } as any);

    expect(usersService.findByEmail).toHaveBeenCalledWith("a@b.c");
    expect(usersConfigService.createDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, email: "a@b.c", uuid: expect.any(String) }),
    );
    expect(out.accessToken).toBe("signed.jwt.token");
    expect(out.refreshToken).toBe("signed.jwt.token");
    expect(out.user.email).toBe("a@b.c");
    expect(refreshRepo.save).toHaveBeenCalledTimes(1);
  });

  it("refreshToken detects reuse and revokes all live tokens", async () => {
    jwt.verifyAsync.mockResolvedValue({ sub: "user-uuid", jti: "j1" });
    refreshRepo.findOne.mockResolvedValueOnce({
      id: 5,
      userId: 1,
      jti: "j1",
      hash: "h",
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 10000),
    });

    await expect(svc.refreshToken("stolen.token")).rejects.toBeInstanceOf(RefreshReusedError);
    expect(refreshRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1 }),
      expect.objectContaining({ revokedAt: expect.any(Date) }),
    );
  });
});
