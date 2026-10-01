import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { User } from '@/core/users/entities/user.entity';

import { UpdateUsersConfigInput } from './dto/update-users-config.input';
import { UsersConfig } from './entities/users-config.entity';
import { DEFAULT_BRAND_COLORS } from './users-config.defaults';

@Injectable()
export class UsersConfigService {
  constructor(
    @InjectRepository(UsersConfig)
    private readonly repo: Repository<UsersConfig>,
  ) {}

  findByUserUuid(userUuid: string): Promise<UsersConfig | null> {
    return this.repo.findOne({ where: { user: { uuid: userUuid } } });
  }

  createDefault(user: User, manager?: EntityManager): Promise<UsersConfig> {
    const repo = manager ? manager.getRepository(UsersConfig) : this.repo;
    const entity = repo.create({
      uuid: uuidv4(),
      userId: user.id,
      ...DEFAULT_BRAND_COLORS,
    });
    return repo.save(entity);
  }

  async update(
    userUuid: string,
    input: UpdateUsersConfigInput,
  ): Promise<UsersConfig> {
    const existing = await this.findByUserUuid(userUuid);
    if (!existing) throw new NotFoundException('UsersConfig not found');
    await this.repo.update({ uuid: existing.uuid }, input);
    return (await this.findByUserUuid(userUuid))!;
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  async deleteAllForUser(
    userId: number,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(UsersConfig).delete({ userId });
  }
}
