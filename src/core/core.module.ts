import { Module } from '@nestjs/common';

import { AuthModule } from './auth/auth.module';
import { LegalModule } from './legal/legal.module';
import { UsersConfigModule } from './users-config/users-config.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [UsersModule, UsersConfigModule, LegalModule, AuthModule],
  exports: [UsersModule, UsersConfigModule, LegalModule, AuthModule],
})
export class CoreModule {}
