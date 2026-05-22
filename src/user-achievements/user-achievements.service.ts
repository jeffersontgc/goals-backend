import { Injectable } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { QueryFailedError, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { AchievementsService } from "@/achievements/achievements.service";

import { UserAchievement } from "./entities/user-achievement.entity";

@Injectable()
export class UserAchievementsService {
  constructor(
    @InjectRepository(UserAchievement) private readonly repo: Repository<UserAchievement>,
    private readonly catalog: AchievementsService,
    private readonly events: EventEmitter2,
  ) {}

  list(userId: number): Promise<UserAchievement[]> {
    return this.repo.find({
      where: { userId },
      order: { unlockedAt: "DESC" },
    });
  }

  async unlock(userId: number, code: string): Promise<UserAchievement> {
    const ach = await this.catalog.findByCode(code);
    const existing = await this.repo.findOne({ where: { userId, achievementId: ach.id } });
    if (existing) return existing;
    try {
      const saved = await this.repo.save(
        this.repo.create({ uuid: uuidv4(), userId, achievementId: ach.id }),
      );
      this.events.emit("achievement.unlocked", { userId, achievement: ach });
      return saved;
    } catch (err) {
      if (err instanceof QueryFailedError && (err as unknown as { code?: string }).code === "23505") {
        const row = await this.repo.findOne({ where: { userId, achievementId: ach.id } });
        if (row) return row;
      }
      throw err;
    }
  }
}
