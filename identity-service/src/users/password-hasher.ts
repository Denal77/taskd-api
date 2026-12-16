// Décorateur qui rend la classe injectable par Nest
import { Injectable } from '@nestjs/common';
// Bibliothèque argon2 reconnue
import { hash, verify } from '@node-rs/argon2';

// Enveloppe autour d'argon2 : le reste du code ne dépend pas de la bibliothèque choisie
@Injectable()
export class PasswordHasher {
  // Transforme "MonMotDePasse1" en "$argon2id$v=19$m=19456,t=2,p=1$...". Impossible à inverser
  // Réglages par défaut : argon2id, 19 Mo de mémoire, 2 passes
  async hash(plainPassword: string): Promise<string> {
    return hash(plainPassword);
  }

  // Vérifie qu'un mot de passe correspond à un hash (servira à la connexion, tâche 3)
  async verify(passwordHash: string, plainPassword: string): Promise<boolean> {
    return verify(passwordHash, plainPassword);
  }
}