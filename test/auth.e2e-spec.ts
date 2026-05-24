import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import * as jwt from "jsonwebtoken";
import request from "supertest";

import { AppModule } from "../src/app.module";

jest.setTimeout(60000);

describe("auth flow", () => {
  let app: INestApplication;
  let warnSpy: jest.SpyInstance;

  beforeAll(async () => {
    warnSpy = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    warnSpy.mockRestore();
  });

  const gql = (token?: string) =>
    (query: string, variables?: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post("/graphql")
        .set(token ? { Authorization: `Bearer ${token}` } : {})
        .send({ query, variables });

  const newEmail = (tag: string) => `e2e_auth_${tag}_${Date.now()}@x.test`;

  const register = (
    input: { email: string; password: string; firstName?: string; lastName?: string },
  ) =>
    gql()(
      `mutation($i: RegisterInput!){
         register(input:$i){
           accessToken refreshToken
           user { uuid email firstName lastName currency }
         }
       }`,
      { i: { firstName: "E2E", ...input } },
    );

  const login = (input: { email: string; password: string }) =>
    gql()(
      `mutation($i: LoginInput!){
         login(input:$i){ accessToken refreshToken user { uuid email } }
       }`,
      { i: input },
    );

  const refresh = (refreshToken: string) =>
    gql()(
      `mutation($r: String!){
         refreshToken(refreshToken:$r){ accessToken refreshToken user { uuid } }
       }`,
      { r: refreshToken },
    );

  const requestReset = (email: string) =>
    gql()(
      `mutation($i: RequestPasswordResetInput!){
         requestPasswordReset(input:$i){ status message }
       }`,
      { i: { email } },
    );

  const resetPwd = (token: string, newPassword: string) =>
    gql()(
      `mutation($i: ResetPasswordInput!){
         resetPassword(input:$i){ status message }
       }`,
      { i: { token, newPassword } },
    );

  /** Extracts the latest dev-logged password reset token from the captured logger.warn calls. */
  const captureResetToken = (email: string): string => {
    const calls = warnSpy.mock.calls
      .map((c) => String(c[0] ?? ""))
      .filter((s) => s.includes("[DEV password reset]") && s.includes(`email=${email}`));
    expect(calls.length).toBeGreaterThan(0);
    const m = calls[calls.length - 1].match(/token=([^\s]+)/);
    expect(m).not.toBeNull();
    return m![1];
  };

  // ── register ────────────────────────────────────────────────────────────────

  describe("register", () => {
    it("creates a user and returns tokens", async () => {
      const email = newEmail("reg_ok");
      const res = await register({ email, password: "12345678" });
      expect(res.body.errors).toBeUndefined();
      const data = res.body.data.register;
      expect(data.accessToken).toEqual(expect.any(String));
      expect(data.refreshToken).toEqual(expect.any(String));
      expect(data.user.email).toBe(email);
      expect(data.user.uuid).toEqual(expect.any(String));
      expect(data.user.currency).toBe("USD");
    });

    it("rejects duplicate email", async () => {
      const email = newEmail("reg_dup");
      const first = await register({ email, password: "12345678" });
      expect(first.body.errors).toBeUndefined();

      const second = await register({ email, password: "12345678" });
      expect(second.body.errors).toBeDefined();
      expect(second.body.errors[0].message).toMatch(/already registered/i);
    });

    it("rejects password shorter than 8 chars", async () => {
      const res = await register({ email: newEmail("reg_short"), password: "1234567" });
      expect(res.body.errors).toBeDefined();
    });

    it("rejects malformed email", async () => {
      const res = await register({ email: "not-an-email", password: "12345678" });
      expect(res.body.errors).toBeDefined();
    });
  });

  // ── login ───────────────────────────────────────────────────────────────────

  describe("login", () => {
    const password = "12345678";
    let email: string;

    beforeAll(async () => {
      email = newEmail("login");
      const reg = await register({ email, password });
      expect(reg.body.errors).toBeUndefined();
    });

    it("returns tokens for valid credentials", async () => {
      const res = await login({ email, password });
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.login.accessToken).toEqual(expect.any(String));
      expect(res.body.data.login.user.email).toBe(email);
    });

    it("rejects wrong password without leaking info", async () => {
      const res = await login({ email, password: "wrongpass1" });
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toBe("Invalid credentials");
    });

    it("rejects non-existent user with same generic message", async () => {
      const res = await login({ email: newEmail("login_missing"), password });
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toBe("Invalid credentials");
    });
  });

  // ── refresh + logout ────────────────────────────────────────────────────────

  describe("refresh + logout", () => {
    it("rotates tokens and revokes the old refresh", async () => {
      const reg = await register({ email: newEmail("refresh_ok"), password: "12345678" });
      const firstRefresh: string = reg.body.data.register.refreshToken;

      const rotated = await refresh(firstRefresh);
      expect(rotated.body.errors).toBeUndefined();
      const secondRefresh: string = rotated.body.data.refreshToken.refreshToken;
      expect(secondRefresh).not.toBe(firstRefresh);

      // Reusing the old refresh must fail and revoke all sessions.
      const reused = await refresh(firstRefresh);
      expect(reused.body.errors).toBeDefined();
      expect(reused.body.errors[0].message).toMatch(/reuse/i);

      // After reuse-detection the rotated one is also revoked.
      const afterReuse = await refresh(secondRefresh);
      expect(afterReuse.body.errors).toBeDefined();
    });

    it("rejects an invalid refresh token", async () => {
      const res = await refresh("not-a-real-jwt");
      expect(res.body.errors).toBeDefined();
    });

    it("logout revokes refresh; subsequent refresh fails", async () => {
      const reg = await register({ email: newEmail("logout"), password: "12345678" });
      const access: string = reg.body.data.register.accessToken;
      const refreshTok: string = reg.body.data.register.refreshToken;

      const out = await gql(access)(`mutation { logout { status } }`);
      expect(out.body.errors).toBeUndefined();
      expect(out.body.data.logout.status).toBe("ok");

      const after = await refresh(refreshTok);
      expect(after.body.errors).toBeDefined();
    });
  });

  // ── jwt claims ──────────────────────────────────────────────────────────────

  describe("jwt claims", () => {
    let accessSecret: string;
    let refreshSecret: string;

    beforeAll(() => {
      const cfg = app.get(ConfigService);
      accessSecret = cfg.get<string>("JWT_ACCESS_SECRET")!;
      refreshSecret = cfg.get<string>("JWT_REFRESH_SECRET")!;
    });

    const parseTtlSec = (ttl: string): number => {
      const m = ttl.match(/^(\d+)([smhd])$/);
      if (!m) throw new Error(`bad TTL: ${ttl}`);
      const n = Number(m[1]);
      const unit = m[2];
      const mult = unit === "s" ? 1 : unit === "m" ? 60 : unit === "h" ? 3600 : 86400;
      return n * mult;
    };

    it("accessToken carries sub=user.uuid, iat, exp; TTL matches JWT_ACCESS_TTL", async () => {
      const email = newEmail("jwt_access");
      const reg = await register({ email, password: "12345678" });
      const { accessToken, user } = reg.body.data.register;

      const decoded = jwt.verify(accessToken, accessSecret) as jwt.JwtPayload;
      expect(decoded.sub).toBe(user.uuid);
      expect(typeof decoded.iat).toBe("number");
      expect(typeof decoded.exp).toBe("number");

      const cfg = app.get(ConfigService);
      const expectedTtl = parseTtlSec(cfg.get<string>("JWT_ACCESS_TTL") ?? "15m");
      const actualTtl = (decoded.exp as number) - (decoded.iat as number);
      expect(Math.abs(actualTtl - expectedTtl)).toBeLessThanOrEqual(5);
    });

    it("refreshToken carries sub=user.uuid, jti, iat, exp; TTL matches JWT_REFRESH_TTL", async () => {
      const email = newEmail("jwt_refresh");
      const reg = await register({ email, password: "12345678" });
      const { refreshToken, user } = reg.body.data.register;

      const decoded = jwt.verify(refreshToken, refreshSecret) as jwt.JwtPayload & {
        jti?: string;
      };
      expect(decoded.sub).toBe(user.uuid);
      expect(typeof decoded.jti).toBe("string");
      expect((decoded.jti as string).length).toBeGreaterThan(10);
      expect(typeof decoded.iat).toBe("number");
      expect(typeof decoded.exp).toBe("number");

      const cfg = app.get(ConfigService);
      const expectedTtl = parseTtlSec(cfg.get<string>("JWT_REFRESH_TTL") ?? "30d");
      const actualTtl = (decoded.exp as number) - (decoded.iat as number);
      expect(Math.abs(actualTtl - expectedTtl)).toBeLessThanOrEqual(5);
    });

    it("rejects access token when verified with refresh secret (separation)", async () => {
      const reg = await register({ email: newEmail("jwt_xsec1"), password: "12345678" });
      const { accessToken } = reg.body.data.register;
      expect(() => jwt.verify(accessToken, refreshSecret)).toThrow();
    });

    it("rejects refresh token when verified with access secret (separation)", async () => {
      const reg = await register({ email: newEmail("jwt_xsec2"), password: "12345678" });
      const { refreshToken } = reg.body.data.register;
      expect(() => jwt.verify(refreshToken, accessSecret)).toThrow();
    });
  });

  // ── forgot password ─────────────────────────────────────────────────────────

  describe("forgot password", () => {
    it("requestPasswordReset returns ok and logs token for existing user", async () => {
      const email = newEmail("forgot_ok");
      await register({ email, password: "12345678" });

      warnSpy.mockClear();
      const res = await requestReset(email);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.requestPasswordReset.status).toBe("ok");

      const token = captureResetToken(email);
      expect(token.length).toBeGreaterThan(10);
    });

    it("requestPasswordReset returns ok for non-existent email (no enumeration)", async () => {
      warnSpy.mockClear();
      const res = await requestReset(newEmail("forgot_unknown"));
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.requestPasswordReset.status).toBe("ok");

      // No token logged for an unknown email.
      const tokenLogs = warnSpy.mock.calls
        .map((c) => String(c[0] ?? ""))
        .filter((s) => s.includes("[DEV password reset]"));
      expect(tokenLogs).toHaveLength(0);
    });

    it("resetPassword updates the password, marks token used, and revokes refresh tokens", async () => {
      const email = newEmail("forgot_full");
      const oldPassword = "oldpass12";
      const newPassword = "newpass12";

      const reg = await register({ email, password: oldPassword });
      const oldRefresh: string = reg.body.data.register.refreshToken;

      warnSpy.mockClear();
      await requestReset(email);
      const token = captureResetToken(email);

      const reset = await resetPwd(token, newPassword);
      expect(reset.body.errors).toBeUndefined();
      expect(reset.body.data.resetPassword.status).toBe("ok");

      // Old password no longer works.
      const oldLogin = await login({ email, password: oldPassword });
      expect(oldLogin.body.errors).toBeDefined();

      // New password works.
      const newLogin = await login({ email, password: newPassword });
      expect(newLogin.body.errors).toBeUndefined();

      // Refresh issued before the reset is revoked.
      const oldRefreshAttempt = await refresh(oldRefresh);
      expect(oldRefreshAttempt.body.errors).toBeDefined();

      // Reusing the same reset token must fail.
      const reuse = await resetPwd(token, "anotherpass1");
      expect(reuse.body.errors).toBeDefined();
      expect(reuse.body.errors[0].message).toMatch(/invalid or expired/i);
    });

    it("resetPassword fails on a fabricated/invalid token", async () => {
      const res = await resetPwd("nope-not-a-real-token", "12345678");
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/invalid or expired/i);
    });

    it("resetPassword rejects a new password shorter than 8 chars (validation)", async () => {
      // ValidationPipe enforces MinLength(8) before the resolver runs, so we
      // don't need a real token to exercise this guard.
      const res = await resetPwd("any-token", "short");
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/Bad Request|newPassword|8/i);
    });
  });
});
