import { useState } from 'react';

import { isApiError } from '@/api/client';
import type { CodeSentResponse } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { retryAfter } from '@/lib/code-errors';
import { useNow } from '@/lib/time';

type ResendCodeProps = {
  /** Seconds before the first resend is allowed (resend_in from the server). */
  initialWait: number;
  onResend: () => Promise<CodeSentResponse>;
  /** Called after a new code was sent, so the screen can clear the old error. */
  onSent?: () => void;
};

/** "Send a new code", greyed out with a countdown until the server allows it. */
export function ResendCode({ initialWait, onResend, onSent }: ResendCodeProps) {
  const now = useNow(1000);
  const [allowedAt, setAllowedAt] = useState(() => Date.now() + initialWait * 1000);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const wait = Math.max(0, Math.ceil((allowedAt - now.getTime()) / 1000));

  async function resend() {
    setSending(true);
    setMessage(null);
    try {
      const sent = await onResend();
      setAllowedAt(Date.now() + sent.resend_in * 1000);
      setMessage({ text: 'We sent you a new code.', tone: 'info' });
      onSent?.();
    } catch (error) {
      const seconds = retryAfter(error);
      if (seconds !== null) setAllowedAt(Date.now() + seconds * 1000);
      else setMessage({ text: isApiError(error) ? error.message : 'Something went wrong.', tone: 'error' });
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {message ? <Notice message={message.text} tone={message.tone} /> : null}
      <Button
        title={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
        variant="secondary"
        onPress={resend}
        loading={sending}
        disabled={wait > 0}
      />
    </>
  );
}
