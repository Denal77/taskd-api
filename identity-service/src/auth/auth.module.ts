// Outils NestJS
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
// Module officiel des JWT
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../config/env.schema.js';
// Le module des utilisateurs exporte UsersRepository et PasswordHasher
import { UsersModule } from '../users/users.module.js';
import { SESSION_MAX_AGE_DAYS } from './auth.constants.js';
import { AuthService } from './auth.service.js';
import { SessionAuthGuard } from './session-auth.guard.js';
import { SessionsController } from './sessions.controller.js';
import { SessionsRepository } from './sessions.repository.js';
// La route d'inscription, qui a besoin de UsersService ET de AuthService
import { UsersController } from '../users/users.controller.js';
import { RolesGuard } from './roles.guard.js';

// Tout ce qui concerne la connexion et les sessions
@Module({
  imports: [
    UsersModule,
    // Configure JwtService avec le secret lu dans .env
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.getOrThrow('JWT_SECRET', { infer: true }),
        // HS256 : signature avec un secret partagé. On refuse tout autre algorithme (dont "none")
        signOptions: {
          algorithm: 'HS256',
          expiresIn: `${SESSION_MAX_AGE_DAYS}d`,
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  // UsersController est déclaré ICI et pas dans UsersModule : il utilise AuthService
  // Le déclarer dans UsersModule créerait une boucle (UsersModule ⇄ AuthModule)
  controllers: [SessionsController, UsersController],  
  providers: [AuthService, SessionsRepository, SessionAuthGuard, RolesGuard],
  // Le guard et le service serviront aux autres modules (rôles, tâche 4 ; offres, tâche 5)
  exports: [AuthService, SessionAuthGuard, RolesGuard],})
export class AuthModule {}