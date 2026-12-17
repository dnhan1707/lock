/** "Your photo" on the Profile page: add, change, remove, and whether it shows on your partner's profile. */
import { Platform, StyleSheet, Switch, View } from 'react-native';

import type { MeResponse } from '@/api/types';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { AppText } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useRemovePhoto, useSetPhotoSharing, useUploadPhoto } from '@/hooks/use-photo';
import { useTheme } from '@/hooks/use-theme';

export function PhotoSettings({ me }: { me: MeResponse }) {
  const theme = useTheme();
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const sharing = useSetPhotoSharing();
  const busy = upload.isPending || remove.isPending;
  const error = upload.error ?? remove.error ?? sharing.error;
  const share = me.share_photo ?? true;

  return (
    <Card>
      <View style={styles.top}>
        <Avatar name={me.first_name} photoUrl={me.photo_url} photoLabel="Your photo" size={72} />
        <View style={styles.topText}>
          <AppText accessibilityRole="header" variant="heading">
            Your photo
          </AppText>
          <AppText variant="small" color="textSecondary">
            {me.photo_url ? 'Looking good! 📸' : 'No photo yet. People see your initial.'}
          </AppText>
        </View>
      </View>

      <Button
        title={me.photo_url ? 'Change photo' : 'Add photo'}
        variant="secondary"
        loading={upload.isPending && upload.variables === 'library'}
        disabled={busy}
        onPress={() => upload.mutate('library')}
      />
      {Platform.OS === 'web' ? null : (
        <Button
          title="Take a photo"
          variant="secondary"
          loading={upload.isPending && upload.variables === 'camera'}
          disabled={busy}
          onPress={() => upload.mutate('camera')}
        />
      )}
      {me.photo_url ? (
        <Button title="Remove photo" variant="ghost" loading={remove.isPending} disabled={busy} onPress={() => remove.mutate()} />
      ) : null}
      {error ? <Notice message={error.message} /> : null}

      <View style={[styles.shareRow, { borderTopColor: theme.backgroundElement }]}>
        <View style={styles.topText}>
          <AppText variant="bodyStrong">Show my photo on my partner&apos;s profile</AppText>
          <AppText variant="small" color="textSecondary">
            While you&apos;re locked, your face shows on their profile. Off: your initial with a ❤️.
          </AppText>
        </View>
        <Switch
          accessibilityLabel="Show my photo on my partner's profile"
          value={share}
          onValueChange={(value) => sharing.mutate(value)}
          trackColor={{ true: theme.tint, false: theme.backgroundElement }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  topText: { flex: 1, gap: Spacing.half },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderTopWidth: 1, paddingTop: Spacing.three },
});
