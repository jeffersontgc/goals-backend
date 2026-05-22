import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { PushNotificationsService } from "./push-notifications.service";

interface AchievementUnlockedPayload {
  userId: number;
  achievement: { code: string; name: string };
}

interface GoalCompletedPayload {
  userId: number;
  goalId: number;
  goal: { uuid: string; name: string };
}

@Injectable()
export class PushNotificationsListener {
  private readonly logger = new Logger(PushNotificationsListener.name);

  constructor(private readonly push: PushNotificationsService) {}

  @OnEvent("achievement.unlocked")
  async onAchievementUnlocked(p: AchievementUnlockedPayload): Promise<void> {
    try {
      await this.push.sendToUser(p.userId, {
        title: "¡Logro desbloqueado!",
        body: p.achievement.name,
        data: { type: "achievement", code: p.achievement.code },
      });
    } catch (err) {
      this.logger.error("achievement.unlocked push failed", err as Error);
    }
  }

  @OnEvent("goal.completed")
  async onGoalCompleted(p: GoalCompletedPayload): Promise<void> {
    try {
      await this.push.sendToUser(p.userId, {
        title: "¡Meta completada!",
        body: `Lograste tu meta: ${p.goal.name}`,
        data: { type: "goal_completed", goalUuid: p.goal.uuid },
      });
    } catch (err) {
      this.logger.error("goal.completed push failed", err as Error);
    }
  }
}
