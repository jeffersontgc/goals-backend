import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import * as bcrypt from "bcrypt";
import { DataSource, IsNull, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";
import { OAuth2Client } from "google-auth-library";

import { ChangePasswordInput } from "@/auth/dto/change-password.input";
import { LoginInput } from "@/auth/dto/login.input";
import { LoginWithGoogleInput } from "@/auth/dto/login-with-google.input";
import { RegisterInput } from "@/auth/dto/register.input";
import { RequestPasswordResetInput } from "@/auth/dto/request-password-reset.input";
import { ResetPasswordInput } from "@/auth/dto/reset-password.input";
import { PasswordResetToken } from "@/auth/entities/password-reset-token.entity";
import { RefreshToken } from "@/auth/entities/refresh-token.entity";
import { AuthPayload } from "@/auth/types/auth-payload.type";
import { SuccessResponse } from "@/common/types/success-response.type";
import { UsersConfigService } from "@/users-config/users-config.service";
import { User } from "@/users/entities/user.entity";
import { UsersService } from "@/users/users.service";
import { randomBytes } from "crypto";
import { Logger } from "@nestjs/common";
import { Currency } from "@/common/enums";

export class RefreshReusedError extends UnauthorizedException {
  constructor() {
    super("Refresh token reuse detected");
  }
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly users: UsersService,
    private readonly configs: UsersConfigService,
    private readonly jwt: JwtService,
    private readonly cfg: ConfigService,
    private readonly dataSource: DataSource,
    @InjectRepository(RefreshToken) private readonly refreshRepo: Repository<RefreshToken>,
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    @InjectRepository(PasswordResetToken)
    private readonly resetRepo: Repository<PasswordResetToken>,
  ) {
    this.googleClient = new OAuth2Client(this.cfg.get<string>("GOOGLE_CLIENT_ID"));
  }

  async register(input: RegisterInput): Promise<AuthPayload> {
    this.logger.log(`event=register.attempt email=${input.email}`);
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      this.logger.warn(`event=register.duplicate email=${input.email}`);
      throw new BadRequestException("Email already registered");
    }

    const rounds = Number(this.cfg.get("BCRYPT_ROUNDS") ?? 10);
    const passwordHash = await bcrypt.hash(input.password, rounds);

    const user = await this.dataSource.transaction(async (tx) => {
      const repo = tx.getRepository(User);
      const u = await repo.save(
        repo.create({
          uuid: uuidv4(),
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName ?? "",
          currency: input.currency,
        }),
      );
      await this.configs.createDefault(u, tx);
      return u;
    });

    this.logger.log(`event=register.success userId=${user.uuid} email=${user.email}`);
    return this.issueTokens(user);
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    this.logger.log(`event=login.attempt email=${input.email}`);
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      this.logger.warn(`event=login.failed email=${input.email} reason=user_not_found`);
      throw new UnauthorizedException("Invalid credentials");
    }
    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      this.logger.warn(`event=login.failed email=${input.email} reason=bad_password`);
      throw new UnauthorizedException("Invalid credentials");
    }
    this.logger.log(`event=login.success userId=${user.uuid}`);
    return this.issueTokens(user);
  }

  async loginWithGoogle(input: LoginWithGoogleInput): Promise<AuthPayload> {
    this.logger.log(`event=login.google.attempt`);
    let payload;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: input.idToken,
        audience: this.cfg.get<string>("GOOGLE_CLIENT_ID"),
      });
      payload = ticket.getPayload();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Google token verification failed: ${msg}`);
      throw new UnauthorizedException("Invalid Google token");
    }

    if (!payload || !payload.email) {
      throw new UnauthorizedException("Google token payload missing email");
    }

    const { sub: googleId, email, given_name: firstName, family_name: lastName, picture: avatarUrl } = payload;

    let user = await this.usersRepo.findOne({ where: { googleId } });

    if (!user) {
      // Check if user exists by email but doesn't have googleId linked
      user = await this.users.findByEmail(email);

      if (user) {
        // Link googleId to existing user
        await this.usersRepo.update({ id: user.id }, { googleId, avatarUrl: user.avatarUrl || avatarUrl });
        user.googleId = googleId;
        if (!user.avatarUrl) user.avatarUrl = avatarUrl;
      } else {
        // Create new user
        const dummyPassword = randomBytes(32).toString("hex");
        const passwordHash = await bcrypt.hash(dummyPassword, 10);

        user = await this.dataSource.transaction(async (tx) => {
          const repo = tx.getRepository(User);
          const u = await repo.save(
            repo.create({
              uuid: uuidv4(),
              email,
              passwordHash,
              firstName: firstName || "User",
              lastName: lastName || "",
              googleId,
              avatarUrl,
              currency: Currency.USD,
            }),
          );
          await this.configs.createDefault(u, tx);
          return u;
        });
      }
    }

    this.logger.log(`event=login.google.success userId=${user.uuid}`);
    return this.issueTokens(user);
  }

  async refreshToken(token: string): Promise<AuthPayload> {
    let payload: { sub: string; jti: string };
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.cfg.get<string>("JWT_REFRESH_SECRET")!,
      });
    } catch {
      this.logger.warn(`event=token.refresh.invalid reason=verify_failed`);
      throw new UnauthorizedException("Invalid refresh token");
    }

    const row = await this.refreshRepo.findOne({ where: { jti: payload.jti } });
    if (!row) {
      this.logger.warn(`event=token.refresh.invalid reason=jti_not_found jti=${payload.jti}`);
      throw new UnauthorizedException("Refresh token not found");
    }

    if (row.revokedAt !== null) {
      await this.refreshRepo.update(
        { userId: row.userId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      this.logger.warn(`event=token.refresh.reuse_detected userId=${row.userId} jti=${payload.jti}`);
      throw new RefreshReusedError();
    }

    const match = await bcrypt.compare(token, row.hash);
    if (!match) {
      this.logger.warn(`event=token.refresh.invalid reason=hash_mismatch userId=${row.userId}`);
      throw new UnauthorizedException("Refresh token mismatch");
    }

    if (row.expiresAt.getTime() < Date.now()) {
      this.logger.warn(`event=token.refresh.invalid reason=expired userId=${row.userId}`);
      throw new UnauthorizedException("Refresh token expired");
    }

    const user = await this.usersRepo.findOne({ where: { id: row.userId } });
    if (!user) throw new UnauthorizedException("User no longer exists");

    const issued = await this.issueTokensWithJti(user);
    await this.refreshRepo.update(
      { id: row.id },
      { revokedAt: new Date(), replacedByJti: issued.jti },
    );

    this.logger.log(`event=token.refresh.success userId=${user.uuid}`);
    return { accessToken: issued.accessToken, refreshToken: issued.refreshToken, user: issued.user };
  }

  async logout(userUuid: string): Promise<SuccessResponse> {
    const user = await this.users.findByUuid(userUuid);
    if (!user) return { status: "noop", message: "User not found" };
    await this.refreshRepo.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    this.logger.log(`event=logout userId=${user.uuid}`);
    return { status: "ok" };
  }

  async requestPasswordReset(input: RequestPasswordResetInput): Promise<SuccessResponse> {
    this.logger.log(`event=password.reset.requested email=${input.email}`);
    const user = await this.users.findByEmail(input.email);
    // Always return ok to avoid email enumeration.
    if (!user) return { status: "ok" };

    const token = randomBytes(24).toString("base64url");
    const tokenHash = await bcrypt.hash(token, 8);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await this.resetRepo.save(
      this.resetRepo.create({
        uuid: uuidv4(),
        userId: user.id,
        tokenHash,
        expiresAt,
      }),
    );

    // STUB: en prod esto va a un servicio de email. Por ahora lo logueamos.
    this.logger.warn(
      `[DEV password reset] email=${input.email} token=${token} expires=${expiresAt.toISOString()}`,
    );

    return { status: "ok" };
  }

  async resetPassword(input: ResetPasswordInput): Promise<SuccessResponse> {
    const now = new Date();
    const candidates = await this.resetRepo.find({
      where: { usedAt: IsNull() },
      order: { createdAt: "DESC" },
      take: 50,
    });

    let match: PasswordResetToken | null = null;
    for (const row of candidates) {
      if (row.expiresAt.getTime() < now.getTime()) continue;
      if (await bcrypt.compare(input.token, row.tokenHash)) {
        match = row;
        break;
      }
    }

    if (!match) {
      this.logger.warn(`event=password.reset.invalid_token`);
      throw new BadRequestException("Invalid or expired token");
    }

    const rounds = Number(this.cfg.get("BCRYPT_ROUNDS") ?? 10);
    const passwordHash = await bcrypt.hash(input.newPassword, rounds);

    await this.dataSource.transaction(async (tx) => {
      await tx.getRepository(User).update({ id: match.userId }, { passwordHash });
      await tx
        .getRepository(PasswordResetToken)
        .update({ id: match.id }, { usedAt: now });
      await tx
        .getRepository(RefreshToken)
        .update({ userId: match.userId, revokedAt: IsNull() }, { revokedAt: now });
    });

    this.logger.log(`event=password.reset.completed userId=${match.userId}`);
    return { status: "ok" };
  }

  async changePassword(userUuid: string, input: ChangePasswordInput): Promise<SuccessResponse> {
    const user = await this.users.findByUuid(userUuid);
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!ok) throw new BadRequestException("Current password incorrect");

    const rounds = Number(this.cfg.get("BCRYPT_ROUNDS") ?? 10);
    const passwordHash = await bcrypt.hash(input.newPassword, rounds);
    await this.usersRepo.update({ uuid: userUuid }, { passwordHash });

    await this.refreshRepo.update(
      { userId: user.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );

    return { status: "ok" };
  }

  private async issueTokens(user: User): Promise<AuthPayload> {
    const issued = await this.issueTokensWithJti(user);
    return { accessToken: issued.accessToken, refreshToken: issued.refreshToken, user: issued.user };
  }

  private async issueTokensWithJti(user: User): Promise<AuthPayload & { jti: string }> {
    type TtlValue = `${number}${"s" | "m" | "h" | "d"}`;

    const accessToken = await this.jwt.signAsync(
      { sub: user.uuid, email: user.email },
      {
        secret: this.cfg.get<string>("JWT_ACCESS_SECRET")!,
        expiresIn: this.cfg.get<string>("JWT_ACCESS_TTL")! as TtlValue,
      },
    );

    const jti = uuidv4();
    const refreshToken = await this.jwt.signAsync(
      { sub: user.uuid, jti },
      {
        secret: this.cfg.get<string>("JWT_REFRESH_SECRET")!,
        expiresIn: this.cfg.get<string>("JWT_REFRESH_TTL")! as TtlValue,
      },
    );

    const hash = await bcrypt.hash(refreshToken, 4);
    const ttlMs = this.parseTtl(this.cfg.get<string>("JWT_REFRESH_TTL") ?? "30d");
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
    const mult = unit === "s" ? 1000 : unit === "m" ? 60000 : unit === "h" ? 3600000 : 86400000;
    return n * mult;
  }
}
