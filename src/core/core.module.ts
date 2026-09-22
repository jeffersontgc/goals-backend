import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import { UsersConfigModule } from './users-config/users-config.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [UsersModule, UsersConfigModule, AuthModule],
  exports: [UsersModule, UsersConfigModule, AuthModule],
})
export class CoreModule {}
