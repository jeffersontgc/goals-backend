import { Resolver } from "@nestjs/graphql";

import { UsersConfig } from "./entities/users-config.entity";
import { UsersConfigService } from "./users-config.service";

@Resolver(() => UsersConfig)
export class UsersConfigResolver {
  constructor(private readonly service: UsersConfigService) {}
}
