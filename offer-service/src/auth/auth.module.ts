// Décorateur qui déclare un module
import { Module } from '@nestjs/common';
import { IdentityClient } from './identity.client.js';
import { RolesGuard } from './roles.guard.js';
import { SessionAuthGuard } from './session-auth.guard.js';

// Authentification d'offer-service : déléguée à identity-service
@Module({
  providers: [IdentityClient, SessionAuthGuard, RolesGuard],
  exports: [IdentityClient, SessionAuthGuard, RolesGuard],
})
export class AuthModule {}
