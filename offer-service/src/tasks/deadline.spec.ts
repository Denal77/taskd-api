import { describe, expect, it } from 'vitest';
import { isAfterToday, todayIn } from './deadline.js';

describe('deadline', () => {
  it('calcule la date du jour dans le fuseau de Porto-Novo (UTC+1)', () => {
    // 23 h 30 UTC le 9 décembre = 0 h 30 le 10 décembre à Porto-Novo.
    expect(todayIn('Africa/Porto-Novo', new Date('2026-12-09T23:30:00Z'))).toBe(
      '2026-12-10',
    );
  });

  it('refuse aujourd’hui et accepte demain', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    expect(isAfterToday('2026-12-09', now)).toBe(false);
    expect(isAfterToday('2026-12-08', now)).toBe(false);
    expect(isAfterToday('2026-12-10', now)).toBe(true);
  });
});
