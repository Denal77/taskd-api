// Outils NestJS
import { Injectable } from '@nestjs/common';
// Service officiel NestJS qui signe et vérifie les JWT
import { JwtService } from '@nestjs/jwt';
// Outil de hachage (tâche 2) et accès aux utilisateurs
import { PasswordHasher } from '../users/password-hasher.js';
import { UsersRepository } from '../users/users.repository.js';
import type { User } from '../users/user.types.js';
// Données de connexion validées
import type { LoginDto } from './dto/login.dto.js';
// Erreurs métier de la connexion
import {
  AccountLockedError,
  AccountSuspendedError,
  InvalidCredentialsError,
  UnauthenticatedError,
} from './auth.errors.js';
import type { AuthenticatedUser, SessionTokenPayload } from './auth.types.js';
// Règle de blocage (fonction pure)
import { isAccountLocked } from './lockout.js';
// Accès aux tentatives et sessions
import { SessionsRepository } from './sessions.repository.js';

// Résultat d'une connexion réussie : le jeton à mettre dans le cookie, et l'utilisateur
export interface LoginResult {
  token: string;
  user: User;
}

@Injectable()
export class AuthService {
  // Hash d'un mot de passe bidon, calculé une seule fois (voir login, identifiant inconnu)
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly jwt: JwtService,
  ) {}

  // US-05 : se connecter
  async login(input: LoginDto): Promise<LoginResult> {
    // 1. Retrouver le compte par email ou nom d'utilisateur
    const credentials = await this.users.findCredentialsByIdentifier(
      input.identifier,
    );

    // 2. Identifiant inconnu : on fait QUAND MÊME un calcul argon2 pour prendre le même temps,
    //    puis la même erreur qu'un mauvais mot de passe (scénario 12 : énumération de comptes)
    if (!credentials) {
      await this.passwordHasher.verify(
        await this.getDummyHash(),
        input.password,
      );
      throw new InvalidCredentialsError();
    }

    // 3. Compte bloqué après 5 échecs : refus, même avec le bon mot de passe
    const failures = await this.sessions.findRecentFailures(credentials.id);
    if (isAccountLocked(failures, new Date())) {
      throw new AccountLockedError();
    }

    // 4. Mauvais mot de passe : on note l'échec, puis la même erreur que l'identifiant inconnu
    const passwordOk = await this.passwordHasher.verify(
      credentials.passwordHash,
      input.password,
    );
    if (!passwordOk) {
      await this.sessions.recordFailedAttempt(credentials.id);
      throw new InvalidCredentialsError();
    }

    // 5. Compte suspendu : on ne le dit qu'à quelqu'un qui connaît le bon mot de passe
    if (credentials.isSuspended) {
      throw new AccountSuspendedError();
    }

    // 6. Tout est bon : on ouvre une session et on signe le JWT qui la désigne
    const token = await this.startSession(credentials.id);

    // 7. On renvoie aussi l'utilisateur pour la réponse (sans le hash)
    const user = await this.users.findById(credentials.id);
    return { token, user: user! };
  }

  // Ouvre une session en base puis signe un JWT qui la désigne.
  // Utilisée par la connexion ET par l'inscription (US-03 : « l'utilisateur est connecté »).
  async startSession(userId: string): Promise<string> {
    const sessionId = await this.sessions.openSession(userId);
    const payload: SessionTokenPayload = { sub: userId, sid: sessionId };
    return this.jwt.signAsync(payload);

  }
  // Appelée par le guard à CHAQUE requête protégée : transforme un jeton en utilisateur connecté
  async authenticate(token: string | undefined): Promise<AuthenticatedUser> {
    // Pas de cookie : pas connecté.
    if (!token) throw new UnauthenticatedError();

    // Vérifie la signature, l'algorithme et l'expiration. Jeton modifié ou expiré : exception
    let payload: SessionTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<SessionTokenPayload>(token);
    } catch {
      throw new UnauthenticatedError();
    }

    // Le JWT est authentique, mais la session vit-elle encore ? (déconnexion, inactivité, suspension)
    // Elle renvoie aussi les rôles du compte (tâche 4), ou null si la session n'est plus valable
    const roles = await this.sessions.touchActiveSession(
      payload.sid,
      payload.sub,
    );
    if (!roles) throw new UnauthenticatedError();

    return { id: payload.sub, sessionId: payload.sid, roles };
  }

  // US-05 : déconnexion, la session est fermée côté serveur
  async logout(sessionId: string): Promise<void> {
    await this.sessions.invalidate(sessionId);
  }

  // Lit l'utilisateur connecté (GET /sessions/current)
  async getCurrentUser(userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthenticatedError();
    return user;
  }

  // Calcule le hash bidon au premier besoin, puis le réutilise
  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.passwordHasher.hash('dummy-password-for-timing-1');
    return this.dummyHash;
  }
}