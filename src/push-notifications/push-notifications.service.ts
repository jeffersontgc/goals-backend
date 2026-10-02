import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { getErrorClassName, maskToken } from '@/common/utils/log-safety.util';

import { PushToken } from './entities/push-token.entity';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/** Resultado de un envio, para quien necesita reintentar. */
export type PushOutcome = 'sent' | 'no_tokens' | 'failed';

export interface RegisterPushTokenParams {
  token: string;
  platform: string;
}

interface ExpoTicket {
  status: string;
  details?: { error?: string };
}

/** Una peticion colgada a Expo cuenta como fallo en lugar de bloquear. */
const EXPO_REQUEST_TIMEOUT_MS = 10_000;
const TICKET_OK = 'ok';

@Injectable()
export class PushNotificationsService {
  private readonly logger = new Logger(PushNotificationsService.name);

  constructor(
    @InjectRepository(PushToken)
    private readonly pushTokenRepository: Repository<PushToken>,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Envia el mensaje a todos los dispositivos del usuario. No lanza nunca: un
   * push que falla no debe tumbar la operacion de dominio que lo disparo.
   */
  async send(userId: number, payload: PushPayload): Promise<void> {
    await this.sendWithOutcome(userId, payload);
  }

  /**
   * Igual que `send`, y ademas dice como fue, para quien debe reintentar (los
   * recordatorios). Tampoco lanza:
   * - `no_tokens`: el usuario no tiene dispositivos; no se envia nada;
   * - `failed`: la peticion fallo o expiro, Expo respondio fuera de 2xx, o
   *   rechazo todos los mensajes;
   * - `sent`: al menos un dispositivo lo acepto (un token malo entre varios no
   *   es un fallo).
   */
  async sendWithOutcome(
    userId: number,
    payload: PushPayload,
  ): Promise<PushOutcome> {
    try {
      return await this.deliver(userId, payload);
    } catch (err) {
      this.logger.error(
        `fallo el envio de push al usuario ${userId}`,
        getErrorClassName(err),
      );
      return 'failed';
    }
  }

  private async deliver(
    userId: number,
    payload: PushPayload,
  ): Promise<PushOutcome> {
    const tokens = await this.pushTokenRepository.find({
      where: { userId },
    });
    if (tokens.length === 0) return 'no_tokens';

    const messages = tokens.map((row) => ({
      to: row.token,
      sound: 'default',
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
    }));

    const response = await fetch(
      this.configService.get<string>('EXPO_PUSH_URL') as string,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(EXPO_REQUEST_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      this.logger.warn(
        `Expo respondio ${response.status} para el usuario ${userId}`,
      );
      return 'failed';
    }

    const result = (await response.json()) as { data?: ExpoTicket[] };
    const tickets = result.data ?? [];
    await this.dropDeadTokensSafely(userId, tokens, tickets);

    if (tickets.some((ticket) => ticket.status === TICKET_OK)) return 'sent';
    this.logger.warn(`Expo rechazo todos los mensajes del usuario ${userId}`);
    return 'failed';
  }

  /**
   * Expo ya acepto o rechazo los mensajes: un fallo al limpiar tokens no cambia
   * el resultado del envio (si no, el llamador reintentaria algo ya enviado).
   */
  private async dropDeadTokensSafely(
    userId: number,
    tokens: PushToken[],
    tickets: ExpoTicket[],
  ): Promise<void> {
    try {
      await this.dropDeadTokens(tokens, tickets);
    } catch (err) {
      this.logger.error(
        `fallo la limpieza de tokens del usuario ${userId}`,
        getErrorClassName(err),
      );
    }
  }

  /**
   * Los tickets vienen en el mismo orden que los mensajes enviados, asi que
   * el indice identifica el token.
   */
  private async dropDeadTokens(
    tokens: PushToken[],
    tickets: ExpoTicket[],
  ): Promise<void> {
    const deadTokens = tokens.filter(
      (_, index) => tickets[index]?.details?.error === 'DeviceNotRegistered',
    );
    for (const row of deadTokens) {
      this.logger.log(`borrando token no registrado ${maskToken(row.token)}`);
      await this.pushTokenRepository.delete({ token: row.token });
    }
  }

  /**
   * Registra el token. Si ya existia se refresca y se reasigna al usuario
   * actual: el mismo dispositivo puede cambiar de cuenta y el token es unico
   * por dispositivo.
   */
  async register(
    userId: number,
    input: RegisterPushTokenParams,
  ): Promise<PushToken> {
    const existing = await this.pushTokenRepository.findOne({
      where: { token: input.token },
    });

    if (existing) {
      existing.userId = userId;
      existing.platform = input.platform;
      // Minimizacion de datos: nada lee el nombre del dispositivo (en Android es
      // el que puso el usuario). Ya no se guarda y se vacia el que hubiera.
      existing.deviceName = null;
      return this.pushTokenRepository.save(existing);
    }

    return this.pushTokenRepository.save(
      this.pushTokenRepository.create({
        uuid: uuidv4(),
        userId,
        token: input.token,
        platform: input.platform,
        deviceName: null,
      }),
    );
  }

  async unregister(userId: number, token: string): Promise<boolean> {
    const result = await this.pushTokenRepository.delete({ userId, token });
    return (result.affected ?? 0) > 0;
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  async deleteAllForUser(
    userId: number,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(PushToken).delete({ userId });
  }
}
