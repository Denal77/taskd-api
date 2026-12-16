import type { AuthenticatedUser } from '../../src/auth/auth.types.js';
import type {
  SuggestedCollaborator,
  UserSummary,
} from '../../src/auth/identity.client.js';
import { UnauthenticatedError } from '../../src/auth/auth.errors.js';

// Faux identity-service : un simple carnet « jeton → utilisateur ».
export class FakeIdentityClient {
  private readonly sessions = new Map<string, AuthenticatedUser>();
  private readonly summaries = new Map<string, UserSummary>();
  // Nombre d'appels à getUserSummaries (pour vérifier qu'il n'y en a qu'un par liste).
  summaryCalls = 0;

  // Déclare une session valable pour les tests.
  // profileCompleted vaut false si on ne le précise pas.
  register(
    token: string,
    user: Omit<AuthenticatedUser, 'profileCompleted'> & {
      profileCompleted?: boolean;
    },
  ): void {
    this.sessions.set(token, {
      ...user,
      profileCompleted: user.profileCompleted ?? false,
    });
  }

  // Oublie toutes les sessions entre deux tests.
  clear(): void {
    this.sessions.clear();
    this.summaries.clear();
    this.summaryCalls = 0;
    this.suggestions = [];
    this.lastSuggestionCall = null;
  }

  // Même signature que le vrai IdentityClient.
  async verifySession(token: string): Promise<AuthenticatedUser> {
    const user = this.sessions.get(token);
    if (!user) throw new UnauthenticatedError();
    return Promise.resolve(user);
  }

  // Déclare le résumé d'un candidat (nom, titre, extrait).
  registerSummary(summary: UserSummary): void {
    this.summaries.set(summary.userId, summary);
  }

  // Même signature que le vrai IdentityClient.
  async getUserSummaries(userIds: string[]): Promise<UserSummary[]> {
    this.summaryCalls += 1;
    return Promise.resolve(
      userIds.flatMap((id) => {
        const summary = this.summaries.get(id);
        return summary ? [summary] : [];
      }),
    );
  }

  // Suggestions préparées par le test, et dernier appel reçu (pour vérifier les exclusions).
  suggestions: SuggestedCollaborator[] = [];
  lastSuggestionCall: {
    skillIds: string[];
    excludeUserIds: string[];
    limit: number;
  } | null = null;

  async getSuggestions(
    skillIds: string[],
    excludeUserIds: string[],
    limit: number,
  ): Promise<SuggestedCollaborator[]> {
    this.lastSuggestionCall = { skillIds, excludeUserIds, limit };
    return Promise.resolve(
      this.suggestions
        .filter((s) => !excludeUserIds.includes(s.userId))
        .slice(0, limit),
    );
  }
}
