import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { TypeOrmModule } from "@nestjs/typeorm";

import { UsersConfigModule } from "@/users-config/users-config.module";
import { UsersModule } from "@/users/users.module";

import { PasswordResetToken } from "./entities/password-reset-token.entity";
import { RefreshToken } from "./entities/refresh-token.entity";
import { GqlAuthGuard } from "./guards/gql-auth.guard";
import { AuthResolver } from "./resolvers/auth.resolver";
import { AuthService } from "./services/auth.service";
import { JwtStrategy } from "./strategies/jwt.strategy";

@Module({
  imports: [
    UsersModule,
    UsersConfigModule,
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>("JWT_ACCESS_SECRET")!,
        signOptions: { expiresIn: config.get<string>("JWT_ACCESS_TTL")! as `${number}${"s" | "m" | "h" | "d"}` },
      }),
    }),
    TypeOrmModule.forFeature([RefreshToken, PasswordResetToken]),
  ],
  providers: [
    AuthResolver,
    AuthService,
    JwtStrategy,
    { provide: APP_GUARD, useClass: GqlAuthGuard },
  ],
  exports: [AuthService, JwtStrategy, PassportModule],
})
export class AuthModule {}
