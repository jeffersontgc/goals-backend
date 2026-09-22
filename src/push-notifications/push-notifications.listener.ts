import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { PushNotificationsService } from './push-notifications.service';

interface GoalCompletedPayload {
  userId: number;
  goalId: number;
  goal: { id: number; uuid: string; name: string };
}

@Injectable()
export class PushNotificationsListener {
  private readonly logger = new Logger(PushNotificationsListener.name);

  constructor(private readonly push: PushNotificationsService) {}

  @OnEvent(GOALS_EVENTS.GOAL_COMPLETED)
  async onGoalCompleted(payload: GoalCompletedPayload): Promise<void> {
    try {
      await this.push.send(payload.userId, {
        title: 'Meta completada',
        body: `Lograste tu meta: ${payload.goal.name}`,
        data: { type: 'goal_completed', goalUuid: payload.goal.uuid },
      });
    } catch (err) {
      // Un listener que relanza rompe la operacion que emitio el evento.
      this.logger.error('fallo el push de meta completada', err as Error);
    }
  }
}
