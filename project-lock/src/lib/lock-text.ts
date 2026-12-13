/** How a lock's end is worded, from the reader's side (versions/version2.md, "History"). */
import type { HistoryEntry } from '@/api/types';

/** The partner's first name, or "a deleted account" when their account was removed. */
export function partnerName(entry: Pick<HistoryEntry, 'partner'>): string {
  return entry.partner?.first_name ?? 'a deleted account';
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The one-time message on home: "Alice ended your lock." */
export function lockEndedMessage(entry: HistoryEntry): string {
  const name = partnerName(entry);
  switch (entry.ended_by) {
    case 'both':
      return `You and ${name} ended your lock together.`;
    case 'me':
      return `You ended your lock with ${name}.`;
    default:
      return `${capitalize(name)} ended your lock.`;
  }
}

/** One line in the history: "You ended the lock with Bob." */
export function historyLine(entry: HistoryEntry): string {
  const name = partnerName(entry);
  switch (entry.ended_by) {
    case null:
    case undefined:
      return `Locked with ${name}`;
    case 'me':
      return `You ended the lock with ${name}.`;
    case 'partner':
      return `${capitalize(name)} ended the lock with you.`;
    case 'both':
      return `You and ${name} ended the lock together.`;
  }
}
