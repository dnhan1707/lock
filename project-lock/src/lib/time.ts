import { useEffect, useState } from 'react';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Locked today", "Locked for 1 day", "Locked for 12 days". */
export function lockedForLabel(lockedAt: string, now: Date = new Date()): string {
  const days = Math.max(0, Math.floor((now.getTime() - new Date(lockedAt).getTime()) / DAY_MS));
  if (days === 0) return 'Locked today';
  return `Locked for ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "23h 59m left", "12m left", "less than a minute left". */
export function timeLeftLabel(expiresAt: string, now: Date = new Date()): string {
  const minutes = Math.floor((new Date(expiresAt).getTime() - now.getTime()) / 60_000);
  if (minutes < 1) return 'less than a minute left';
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m left` : `${minutes}m left`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

/** The current time, updated every `intervalMs`, for labels that count down. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
