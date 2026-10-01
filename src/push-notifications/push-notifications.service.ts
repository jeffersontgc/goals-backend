import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { maskToken } from '@/common/utils/log-safety.util';

import { PushToken } from './entities/push-token.entity';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface RegisterPushTokenParams {
  token: string;
  platform: string;
}

interface ExpoTicket {
  status: string;
  details?: { error?: string };
}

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
    try {
      const tokens = await this.pushTokenRepository.find({
        where: { userId },
      });
      if (tokens.length === 0) return;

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
        },
      );

      if (!response.ok) {
        this.logger.warn(
          `Expo respondio ${response.status} para el usuario ${userId}`,
        );
        return;
      }

      const result = (await response.json()) as { data?: ExpoTicket[] };
      await this.dropDeadTokens(tokens, result.data ?? []);
    } catch (err) {
      this.logger.error(
        `fallo el envio de push al usuario ${userId}`,
        err as Error,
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
