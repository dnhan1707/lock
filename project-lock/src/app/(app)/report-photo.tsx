/** Report a photo (versions/version4.md part 3, "Reporting a photo"). Saved for review; the photo stays up. */
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { PhotoReportReason } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText, Title } from '@/components/ui/text';
import { Spacing } from '@/constants/theme';
import { useReportPhoto } from '@/hooks/use-photo';

const REASONS: { reason: PhotoReportReason; title: string }[] = [
  { reason: 'nudity', title: 'Nudity or sexual content' },
  { reason: 'not_a_person', title: "It's not a real person" },
  { reason: 'offensive', title: 'Offensive or hateful' },
  { reason: 'other', title: 'Something else' },
];

export default function ReportPhotoScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const report = useReportPhoto(key ?? '');

  if (report.isSuccess) {
    return (
      <Screen centered footer={<Button title="Done" onPress={() => router.back()} />}>
        <View style={styles.container}>
          <Sticker emoji="🙏" size={110} tone="yellow" />
          <Title center>Thanks for telling us</Title>
          <AppText color="textSecondary" center>
            We&apos;ll take a look at this photo.
          </AppText>
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title="Cancel" variant="ghost" disabled={report.isPending} onPress={() => router.back()} />}>
      <View style={styles.container}>
        <Sticker emoji="🚩" size={110} tone="yellow" />
        <Title center>What&apos;s wrong with this photo?</Title>
        {REASONS.map(({ reason, title }) => (
          <Button
            key={reason}
            title={title}
            variant="secondary"
            loading={report.isPending && report.variables === reason}
            disabled={report.isPending}
            onPress={() => report.mutate(reason)}
          />
        ))}
        {report.error ? <Notice message={report.error.message} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
});
