import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module.js';

// Une compétence du référentiel (US-51).
export interface Skill {
  id: string;
  name: string;
}

// Lecture du référentiel offer.skills (géré plus tard par l'administrateur, US-51).
@Injectable()
export class SkillsRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  // Toutes les compétences, par ordre alphabétique.
  async findAll(): Promise<Skill[]> {
    const { rows } = await this.pool.query<Skill>(
      'SELECT id, name FROM offer.skills ORDER BY name, id',
    );
    return rows;
  }
}
