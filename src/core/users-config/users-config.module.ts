import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UsersConfig } from './entities/users-config.entity';
import { UsersConfigResolver } from './users-config.resolver';
import { UsersConfigService } from './users-config.service';

@Module({
  imports: [TypeOrmModule.forFeature([UsersConfig])],
  providers: [UsersConfigResolver, UsersConfigService],
  exports: [UsersConfigService],
})
export class UsersConfigModule {}
