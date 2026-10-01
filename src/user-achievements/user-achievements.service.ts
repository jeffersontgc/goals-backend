import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, QueryFailedError, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { AchievementsService } from "@/achievements/achievements.service";

import { UserAchievement } from "./entities/user-achievement.entity";

@Injectable()
export class UserAchievementsService {
  constructor(
    @InjectRepository(UserAchievement) private readonly repo: Repository<UserAchievement>,
    private readonly catalog: AchievementsService,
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
      return await this.repo.save(
        this.repo.create({ uuid: uuidv4(), userId, achievementId: ach.id }),
      );
    } catch (err) {
      if (err instanceof QueryFailedError && (err as unknown as { code?: string }).code === "23505") {
        const row = await this.repo.findOne({ where: { userId, achievementId: ach.id } });
        if (row) return row;
      }
      throw err;
    }
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  async deleteAllForUser(
    userId: number,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(UserAchievement).delete({ userId });
  }
}
