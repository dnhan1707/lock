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

/**
 * When an account was made (versions/version4.md part 2): "Joined today", "Joined yesterday",
 * "Joined 12 days ago", and from 60 days only the month and year, "Joined March 2026".
 */
export function joinedLabel(joinedAt: string, now: Date = new Date()): string {
  const joined = new Date(joinedAt);
  const days = Math.max(0, Math.floor((now.getTime() - joined.getTime()) / DAY_MS));
  if (days === 0) return 'Joined today';
  if (days === 1) return 'Joined yesterday';
  if (days < 60) return `Joined ${days} days ago`;
  return `Joined ${joined.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
}

/** "just now", "5 min ago", "2 h ago", "yesterday". */
export function agoLabel(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return hours < 48 ? 'yesterday' : `${Math.floor(hours / 24)} days ago`;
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
