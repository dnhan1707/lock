/** "Right now" picker (versions/version5.md, part 1): tap a tile and it's set. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Pencil } from '@/components/ui/pencil';
import { Screen } from '@/components/ui/screen';
import { AppText, Title } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { useClearMood, useSetMood } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { DOING, FEELING, type MoodChoice } from '@/lib/together';

export default function MoodScreen() {
  const me = useMe();
  const set = useSetMood();
  const clear = useClearMood();
  const current = me.data?.lock?.my_mood ?? null;
  const [note, setNote] = useState(current?.note ?? '');
  const partner = me.data?.lock?.partner.first_name ?? 'your partner';

  function choose(choice: MoodChoice) {
    set.mutate({ mood: choice.key, note: note.trim() || null }, { onSuccess: () => router.back() });
  }

  return (
    <Screen
      footer={
        current ? (
          <Button
            title="Clear my status"
            variant="ghost"
            loading={clear.isPending}
            onPress={() => clear.mutate(undefined, { onSuccess: () => router.back() })}
          />
        ) : undefined
      }
    >
      <View style={styles.container}>
        <Title>What are you up to?</Title>
        <AppText color="textSecondary">Tap one and {partner} will see it right away.</AppText>
        <TextField
          label="Add a note (optional)"
          placeholder="finally beat level 7"
          value={note}
          onChangeText={setNote}
          maxLength={60}
          hint={`${note.length}/60`}
        />
        {set.error ? <Notice message={set.error.message} /> : null}
        <Group title="Doing" choices={DOING} current={current?.mood} busy={set.isPending} onChoose={choose} />
        <Group title="Feeling" choices={FEELING} current={current?.mood} busy={set.isPending} onChoose={choose} />
      </View>
    </Screen>
  );
}

function Group({
  title,
  choices,
  current,
  busy,
  onChoose,
}: {
  title: string;
  choices: MoodChoice[];
  current: string | undefined;
  busy: boolean;
  onChoose: (choice: MoodChoice) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.group}>
      <AppText accessibilityRole="header" variant="heading">
        {title}
      </AppText>
      <View style={styles.grid}>
        {choices.map((choice) => {
          const selected = choice.key === current;
          return (
            <Pressable
              key={choice.key}
              accessibilityRole="button"
              accessibilityLabel={choice.label}
              accessibilityState={{ selected, disabled: busy }}
              disabled={busy}
              onPress={() => onChoose(choice)}
              style={({ pressed }) => [
                styles.tile,
                {
                  // The current one is yellow, stuck on crooked.
                  transform: [{ rotate: selected ? '-3deg' : '0deg' }, { scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              <Pencil
                seed={choice.key}
                stroke={theme.border}
                fill={selected ? theme.accentSoft : theme.surface}
                shadow={theme.shadow}
                radius={16}
              />
              <Text style={styles.emoji}>{choice.emoji}</Text>
              <AppText variant="small" center numberOfLines={2}>
                {choice.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  group: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: {
    width: '31%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    padding: Spacing.one,
  },
  emoji: { fontSize: 32 },
});
