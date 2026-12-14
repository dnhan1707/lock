import { StyleSheet, Text, View } from 'react-native';

import type { DeletionInfo } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Radius, Spacing } from '@/constants/theme';
import { useCancelDeletion } from '@/hooks/use-account';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/time';

/** Shown on home and profile while the account is scheduled for deletion. */
export function DeletionBanner({ deletion }: { deletion: DeletionInfo }) {
  const theme = useTheme();
  const cancel = useCancelDeletion();
  return (
    <View style={[styles.banner, { borderColor: theme.danger }]}>
      <Text style={[styles.text, { color: theme.text }]}>
        Your account will be deleted on {formatDate(deletion.delete_after)}.
      </Text>
      {cancel.isError ? <Notice message={cancel.error.message} /> : null}
      <Button title="Cancel deletion" variant="secondary" loading={cancel.isPending} onPress={() => cancel.mutate()} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1, borderRadius: Radius.medium, padding: Spacing.three, gap: Spacing.two },
  text: { fontSize: 16, lineHeight: 22 },
});
