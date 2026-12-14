import type { HistoryEntry } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sticker } from '@/components/ui/sticker';
import { AppText } from '@/components/ui/text';
import { useDismissLockEndedNotice } from '@/hooks/use-breakups';
import { lockEndedMessage } from '@/lib/lock-text';

/** Shown once after the partner ended the lock (v2 has no push, so this is how they find out). */
export function LockEndedNotice({ entry }: { entry: HistoryEntry }) {
  const dismiss = useDismissLockEndedNotice();
  return (
    <Card>
      <Sticker emoji={entry.ended_by === 'both' ? '🕊️' : '🫶'} size={110} tone="yellow" />
      <AppText accessibilityRole="header" variant="title" center>
        {lockEndedMessage(entry)}
      </AppText>
      <AppText color="textSecondary" center>
        It&apos;s saved in your history. You can lock in with someone whenever you&apos;re ready.
      </AppText>
      <Button title="OK" loading={dismiss.isPending} onPress={() => dismiss.mutate(entry.relationship_id)} />
    </Card>
  );
}
