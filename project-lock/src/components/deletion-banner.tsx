import type { DeletionInfo } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { AppText } from '@/components/ui/text';
import { useCancelDeletion } from '@/hooks/use-account';
import { formatDate } from '@/lib/time';

/** Shown on home and profile while the account is scheduled for deletion. */
export function DeletionBanner({ deletion }: { deletion: DeletionInfo }) {
  const cancel = useCancelDeletion();
  return (
    <Card tone="yellow">
      <AppText variant="bodyStrong">Your account will be deleted on {formatDate(deletion.delete_after)}.</AppText>
      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel deletion" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </Card>
  );
}
