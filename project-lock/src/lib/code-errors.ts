import { isApiError } from '@/api/client';

/** What to show under the code field for a code error from the server, or null if it isn't one. */
export function codeErrorMessage(error: unknown): string | null {
  if (!isApiError(error)) return null;
  switch (error.code) {
    case 'INVALID_CODE': {
      const left = (error.details as { attempts_left?: number } | null)?.attempts_left;
      if (left === 0) return 'That code is wrong. Get a new code.';
      if (left === 1) return 'That code is wrong. 1 try left.';
      if (typeof left === 'number') return `That code is wrong. ${left} tries left.`;
      return 'That code is wrong.';
    }
    case 'CODE_EXPIRED':
      return 'This code has expired. Get a new code.';
    case 'TOO_MANY_ATTEMPTS':
      return 'Too many tries. Get a new code.';
    default:
      return null;
  }
}

/** Seconds to wait from a 429 CODE_RECENTLY_SENT, or null. */
export function retryAfter(error: unknown): number | null {
  if (!isApiError(error, 'CODE_RECENTLY_SENT')) return null;
  const seconds = (error.details as { retry_after?: number } | null)?.retry_after;
  return typeof seconds === 'number' ? seconds : 30;
}
