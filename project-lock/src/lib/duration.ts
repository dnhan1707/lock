const MONTH_DAYS = 30.44;

/** How long a lock lasted, in friendly words: "Less than a day", "5 days", "3 weeks", "4 months", "1 year 2 months". */
export function lastedLabel(days: number): string {
  if (days < 1) return 'Less than a day';
  if (days < 14) return plural(days, 'day');
  if (days < 60) return plural(Math.floor(days / 7), 'week');
  if (days < 365) return plural(Math.floor(days / MONTH_DAYS), 'month');
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / MONTH_DAYS);
  return months ? `${plural(years, 'year')} ${plural(months, 'month')}` : plural(years, 'year');
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
