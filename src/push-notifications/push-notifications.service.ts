import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { SuccessResponse } from "@/common/types/success-response.type";

import { RegisterPushTokenInput } from "./dto/register-push-token.input";
import { PushToken } from "./entities/push-token.entity";

interface ExpoMessage {
  to: string;
  sound?: "default";
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

interface ExpoReceipt {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

@Injectable()
export class PushNotificationsService {
  private readonly logger = new Logger(PushNotificationsService.name);

  constructor(
    @InjectRepository(PushToken)
    private readonly repo: Repository<PushToken>,
  ) {}

  async register(userId: number, input: RegisterPushTokenInput): Promise<SuccessResponse> {
    const existing = await this.repo.findOne({ where: { token: input.token } });
    if (existing) {
      existing.userId = userId;
      existing.platform = input.platform;
      existing.deviceName = input.deviceName ?? existing.deviceName;
      existing.lastSeenAt = new Date();
      await this.repo.save(existing);
      return { status: "ok", uuid: existing.uuid };
    }
    const row = this.repo.create({
      uuid: uuidv4(),
      userId,
      token: input.token,
      platform: input.platform,
      deviceName: input.deviceName ?? null,
    });
    const saved = await this.repo.save(row);
    return { status: "ok", uuid: saved.uuid };
  }

  async unregister(token: string): Promise<SuccessResponse> {
    const row = await this.repo.findOne({ where: { token } });
    if (!row) return { status: "noop" };
    await this.repo.delete({ id: row.id });
    return { status: "ok", uuid: row.uuid };
  }

  async sendToUser(
    userId: number,
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    const tokens = await this.repo.find({ where: { userId } });
    if (tokens.length === 0) return;
    await this.sendToTokens(tokens, payload);
  }

  async sendToUsers(
    userIds: number[],
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    if (userIds.length === 0) return;
    const tokens = await this.repo.find({ where: { userId: In(userIds) } });
    if (tokens.length === 0) return;
    await this.sendToTokens(tokens, payload);
  }

  private async sendToTokens(
    tokens: PushToken[],
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    const messages: ExpoMessage[] = tokens.map((t) => ({
      to: t.token,
      sound: "default",
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
    }));

    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
        },
        body: JSON.stringify(messages),
      });
      const json = (await res.json()) as { data?: ExpoReceipt[]; errors?: unknown };
      if (json.errors) {
        this.logger.error(`Expo push errors: ${JSON.stringify(json.errors)}`);
        return;
      }
      const receipts = json.data ?? [];
      const invalidTokenIds: number[] = [];
      receipts.forEach((r, i) => {
        if (r.status === "error" && r.details?.error === "DeviceNotRegistered") {
          invalidTokenIds.push(tokens[i].id);
        }
      });
      if (invalidTokenIds.length > 0) {
        await this.repo.delete({ id: In(invalidTokenIds) });
        this.logger.log(`Removed ${invalidTokenIds.length} invalid push tokens`);
      }
    } catch (err) {
      this.logger.error("Expo push request failed", err as Error);
    }
  }
}
