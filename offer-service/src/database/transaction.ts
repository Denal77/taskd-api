import type { Pool, PoolClient } from 'pg';

// Exécute « work » dans UNE transaction : tout est enregistré, ou rien du tout.
// BEGIN ouvre, COMMIT valide, ROLLBACK annule si une erreur survient.
export async function withTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  // Une transaction se fait sur UNE connexion précise, empruntée au pool.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    // Toujours rendre la connexion, même après une erreur.
    client.release();
  }
}

// Vrai si l'erreur PostgreSQL vient de la contrainte d'unicité indiquée (code 23505).
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === '23505' &&
    (error as { constraint?: string }).constraint === constraint
  );
}
