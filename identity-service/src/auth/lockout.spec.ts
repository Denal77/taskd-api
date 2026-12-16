import { isAccountLocked } from './lockout.js';

const minutesAgo = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

describe('isAccountLocked', () => {
  const now = new Date('2026-12-08T12:00:00Z');

  it('Given 4 recent failures, When checking the lock, Then the account is not locked', () => {
    const failures = [1, 2, 3, 4].map((m) => minutesAgo(now, m));

    expect(isAccountLocked(failures, now)).toBe(false);
  });

  it('Given 5 failures within 15 minutes, When checking the lock, Then the account is locked', () => {
    const failures = [1, 2, 3, 4, 5].map((m) => minutesAgo(now, m));

    expect(isAccountLocked(failures, now)).toBe(true);
  });

  it('Given 5 failures spread over more than 15 minutes, When checking the lock, Then the account is not locked', () => {
    const failures = [1, 2, 3, 4, 20].map((m) => minutesAgo(now, m));

    expect(isAccountLocked(failures, now)).toBe(false);
  });

  it('Given a 5th failure 16 minutes ago, When checking the lock, Then the lock has expired', () => {
    const failures = [16, 17, 18, 19, 20].map((m) => minutesAgo(now, m));

    expect(isAccountLocked(failures, now)).toBe(false);
  });
});