import { joinedLabel } from '@/lib/time';

const NOW = new Date('2026-12-15T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

describe('joinedLabel (Version 4)', () => {
  it.each([
    [0, 'Joined today'],
    [0.99, 'Joined today'],
    [1, 'Joined yesterday'],
    [1.5, 'Joined yesterday'],
    [2, 'Joined 2 days ago'],
    [12, 'Joined 12 days ago'],
    [59, 'Joined 59 days ago'],
  ])('%s days old → %s', (days, label) => {
    expect(joinedLabel(ago(days), NOW)).toBe(label);
  });

  it('from 60 days, only the month and year', () => {
    expect(joinedLabel(ago(60), NOW)).toBe('Joined October 2026');
    expect(joinedLabel('2026-03-09T14:30:00Z', NOW)).toBe('Joined March 2026');
  });

  it('a clock slightly behind the server never says a negative age', () => {
    expect(joinedLabel(new Date(NOW.getTime() + 60_000).toISOString(), NOW)).toBe('Joined today');
  });
});
