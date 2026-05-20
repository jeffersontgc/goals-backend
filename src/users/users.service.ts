import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";

import { UpdateUserInput } from "./dto/update-user.input";
import { User } from "./entities/user.entity";

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly usersRepo: Repository<User>) {}

  findByUuid(uuid: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { uuid } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepo.findOne({ where: { email } });
  }

  async update(uuid: string, input: UpdateUserInput): Promise<User> {
    await this.usersRepo.update({ uuid }, input);
    return (await this.findByUuid(uuid))!;
  }
}
