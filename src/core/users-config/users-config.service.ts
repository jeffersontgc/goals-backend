import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { User } from '@/core/users/entities/user.entity';

import { UpdateUsersConfigInput } from './dto/update-users-config.input';
import { UsersConfig } from './entities/users-config.entity';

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
    const entity = repo.create({ uuid: uuidv4(), userId: user.id });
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
}
