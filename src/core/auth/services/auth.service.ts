import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, IsNull, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { ChangePasswordInput } from '@/core/auth/dto/change-password.input';
import { LoginInput } from '@/core/auth/dto/login.input';
import { RegisterInput } from '@/core/auth/dto/register.input';
import { RefreshToken } from '@/core/auth/entities/refresh-token.entity';
import { AuthPayload } from '@/core/auth/types/auth-payload.type';
import { NewAccount } from '@/core/auth/types/new-account.type';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { User } from '@/core/users/entities/user.entity';
import { UsersService } from '@/core/users/users.service';
import { SuccessResponse, ok } from '@/common/types/success-response.type';

export class RefreshReusedError extends UnauthorizedException {
  constructor() {
    super('Refresh token reuse detected');
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly configs: UsersConfigService,
    private readonly jwt: JwtService,
    private readonly cfg: ConfigService,
    private readonly dataSource: DataSource,
    @InjectRepository(RefreshToken)
    private readonly refreshRepo: Repository<RefreshToken>,
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
  ) {}

  async register(input: RegisterInput): Promise<AuthPayload> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) throw new BadRequestException('Email already registered');

    const user = await this.createAccount({
      email: input.email,
      passwordHash: await this.hashPassword(input.password),
      hasPassword: true,
      firstName: input.firstName,
      lastName: input.lastName,
      currency: input.currency,
      timezone: input.timezone,
    });

    return this.issueTokens(user);
  }

  /**
   * Crea el usuario y todo lo que cuelga de el (config por defecto) en una sola
   * transaccion. Es el unico camino de alta: lo usan register y socialLogin.
   */
  async createAccount(account: NewAccount): Promise<User> {
    return this.dataSource.transaction(async (tx) => {
      const repo = tx.getRepository(User);
      const u = await repo.save(
        repo.create({
          uuid: uuidv4(),
          email: account.email,
          passwordHash: account.passwordHash,
          hasPassword: account.hasPassword,
          firstName: account.firstName,
          lastName: account.lastName ?? '',
          currency: account.currency,
          timezone: account.timezone ?? 'UTC',
        }),
      );
      await this.configs.createDefault(u, tx);
      return u;
    });
  }

  hashPassword(plainPassword: string): Promise<string> {
    const rounds = Number(this.cfg.get('BCRYPT_ROUNDS') ?? 10);
    return bcrypt.hash(plainPassword, rounds);
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    const user = await this.users.findByEmail(input.email);
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    return this.issueTokens(user);
  }

  async refreshToken(token: string): Promise<AuthPayload> {
    let payload: { sub: string; jti: string };
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.cfg.get<string>('JWT_REFRESH_SECRET')!,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const row = await this.refreshRepo.findOne({ where: { jti: payload.jti } });
    if (!row) throw new UnauthorizedException('Refresh token not found');

    if (row.revokedAt !== null) {
      await this.refreshRepo.update(
        { userId: row.userId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      throw new RefreshReusedError();
    }

    const match = await bcrypt.compare(token, row.hash);
    if (!match) throw new UnauthorizedException('Refresh token mismatch');

    if (row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const user = await this.usersRepo.findOne({ where: { id: row.userId } });
    if (!user) throw new UnauthorizedException('User no longer exists');

    const issued = await this.issueTokensWithJti(user);
    await this.refreshRepo.update(
      { id: row.id },
      { revokedAt: new Date(), replacedByJti: issued.jti },
    );

    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      user: issued.user,
    };
  }

  async logout(userUuid: string): Promise<SuccessResponse> {
    const user = await this.users.findByUuid(userUuid);
    if (!user) return ok();
    await this.refreshRepo.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return ok();
  }

  async changePassword(
    userUuid: string,
    input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    const user = await this.users.findByUuid(userUuid);
    if (!user) throw new UnauthorizedException();

    // Una cuenta creada por login social tiene una contrasena aleatoria que
    // nadie conoce: la primera vez se crea sin pedir la actual. Solo un false
    // explicito salta la comprobacion.
    if (user.hasPassword !== false) {
      if (!input.currentPassword)
        throw new BadRequestException('Current password required');
      const isCurrentPasswordValid = await bcrypt.compare(
        input.currentPassword,
        user.passwordHash,
      );
      if (!isCurrentPasswordValid)
        throw new BadRequestException('Current password incorrect');
    }

    const passwordHash = await this.hashPassword(input.newPassword);
    await this.usersRepo.update(
      { uuid: userUuid },
      { passwordHash, hasPassword: true },
    );

    await this.refreshRepo.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );

    return ok(undefined, 'contrasena actualizada');
  }

  async issueTokens(user: User): Promise<AuthPayload> {
    const issued = await this.issueTokensWithJti(user);
    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      user: issued.user,
    };
  }

  private async issueTokensWithJti(
    user: User,
  ): Promise<AuthPayload & { jti: string }> {
    type TtlValue = `${number}${'s' | 'm' | 'h' | 'd'}`;

    const accessToken = await this.jwt.signAsync(
      { sub: user.uuid, email: user.email },
      {
        secret: this.cfg.get<string>('JWT_ACCESS_SECRET')!,
        expiresIn: this.cfg.get<string>('JWT_ACCESS_TTL')! as TtlValue,
      },
    );

    const jti = uuidv4();
    const refreshToken = await this.jwt.signAsync(
      { sub: user.uuid, jti },
      {
        secret: this.cfg.get<string>('JWT_REFRESH_SECRET')!,
        expiresIn: this.cfg.get<string>('JWT_REFRESH_TTL')! as TtlValue,
      },
    );

    const hash = await bcrypt.hash(refreshToken, 4);
    const ttlMs = this.parseTtl(
      this.cfg.get<string>('JWT_REFRESH_TTL') ?? '30d',
    );
    await this.refreshRepo.save(
      this.refreshRepo.create({
        userId: user.id,
        jti,
        hash,
        expiresAt: new Date(Date.now() + ttlMs),
      }),
    );

    return { accessToken, refreshToken, user, jti };
  }

  private parseTtl(ttl: string): number {
    const m = ttl.match(/^(\d+)([smhd])$/);
    if (!m) return 30 * 24 * 60 * 60 * 1000;
    const n = Number(m[1]);
    const unit = m[2];
    const mult =
      unit === 's'
        ? 1000
        : unit === 'm'
          ? 60000
          : unit === 'h'
            ? 3600000
            : 86400000;
    return n * mult;
  }
}
