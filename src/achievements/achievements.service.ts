import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { Achievement } from "./entities/achievement.entity";

@Injectable()
export class AchievementsService {
  constructor(
    @InjectRepository(Achievement) private readonly repo: Repository<Achievement>,
  ) {}

  list(): Promise<Achievement[]> {
    return this.repo.find({ where: { isActive: true }, order: { code: "ASC" } });
  }

  async findByCode(code: string): Promise<Achievement> {
    const ach = await this.repo.findOne({ where: { code } });
    if (!ach) throw new NotFoundException();
    return ach;
  }
}
