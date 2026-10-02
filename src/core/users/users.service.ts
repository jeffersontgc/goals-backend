import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { UpdateUserInput } from './dto/update-user.input';
import { User } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
  ) {}

  findByUuid(uuid: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { uuid } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { email } });
  }

  /** Usuarios activos (no borrados), solo los campos que necesita la reconciliacion de analiticas. */
  findAllActiveWithTimezone(): Promise<Pick<User, 'id' | 'timezone'>[]> {
    return this.usersRepo.find({ select: { id: true, timezone: true } });
  }

  /**
   * Zona y moneda de varios usuarios activos en una sola consulta, para los
   * jobs que recorren usuarios (los recordatorios). Un borrado no aparece.
   */
  findLocalesByIds(
    ids: number[],
  ): Promise<Pick<User, 'id' | 'timezone' | 'currency'>[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.usersRepo.find({
      select: { id: true, timezone: true, currency: true },
      where: { id: In(ids) },
    });
  }

  async update(uuid: string, input: UpdateUserInput): Promise<User> {
    await this.usersRepo.update({ uuid }, input);
    return (await this.findByUuid(uuid))!;
  }

  /**
   * Borrado de cuenta: la fila del usuario, borrado FISICO (`delete`, no
   * `softDelete`). Va al final, en la transaccion del llamador, cuando ya no
   * queda nada que dependa de ella.
   */
  async deleteAllForUser(
    userId: number,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(User).delete({ id: userId });
  }
}
