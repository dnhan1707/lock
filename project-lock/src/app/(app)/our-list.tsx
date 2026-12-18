/** "Our list" (versions/version5.md, part 3): one shared list of things to do together. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PlanInfo, PlanKind } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { AppText, Title } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Fonts, Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { useAddPlan, useDeletePlan, usePlans, useUpdatePlan } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/time';
import { kindEmoji, PLAN_KINDS } from '@/lib/together';

export default function OurListScreen() {
  const me = useMe();
  const plans = usePlans();
  const partner = me.data?.lock?.partner.first_name ?? 'your partner';
  const open = plans.data?.filter((p) => !p.done_at) ?? [];
  const done = plans.data?.filter((p) => p.done_at) ?? [];

  return (
    <Screen>
      <View style={styles.container}>
        <Title>Our list</Title>
        <AppText color="textSecondary">Things you and {partner} want to do together.</AppText>
        <AddPlan />

        {plans.isPending ? (
          <AppText color="textSecondary">Loading…</AppText>
        ) : plans.isError ? (
          <Notice message={plans.error.message} />
        ) : plans.data.length === 0 ? (
          <View style={styles.empty}>
            <Sticker emoji="🌈" size={96} tone="yellow" />
            <AppText color="textSecondary" center>
              Nothing yet. What&apos;s the first thing you want to do together?
            </AppText>
          </View>
        ) : (
          <>
            {open.map((plan) => (
              <PlanRow key={plan.id} plan={plan} partner={partner} />
            ))}
            {done.length > 0 ? (
              <AppText accessibilityRole="header" variant="heading" style={styles.doneHeader}>
                Done together 🎉
              </AppText>
            ) : null}
            {done.map((plan) => (
              <PlanRow key={plan.id} plan={plan} partner={partner} />
            ))}
          </>
        )}
      </View>
    </Screen>
  );
}

function AddPlan() {
  const theme = useTheme();
  const add = useAddPlan();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PlanKind>('other');

  function submit() {
    if (!title.trim()) return;
    add.mutate(
      { title: title.trim(), kind },
      {
        onSuccess: () => {
          setTitle('');
          setKind('other');
        },
      },
    );
  }

  return (
    <Card>
      <TextField
        label="Add a plan"
        placeholder="Picnic at the lake"
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        onSubmitEditing={submit}
        returnKeyType="done"
      />
      <View style={styles.kinds}>
        {PLAN_KINDS.map((k) => {
          const selected = k.key === kind;
          return (
            <Pressable
              key={k.key}
              accessibilityRole="button"
              accessibilityLabel={k.label}
              accessibilityState={{ selected }}
              onPress={() => setKind(k.key)}
              style={[
                styles.kind,
                { backgroundColor: selected ? theme.accentSoft : theme.surface, borderColor: theme.border },
                selected && styles.kindOn,
              ]}
            >
              <Text style={styles.kindEmoji}>{k.emoji}</Text>
            </Pressable>
          );
        })}
      </View>
      {add.error ? <Notice message={add.error.message} /> : null}
      <Button title="Add to our list" loading={add.isPending} disabled={!title.trim()} onPress={submit} />
    </Card>
  );
}

function PlanRow({ plan, partner }: { plan: PlanInfo; partner: string }) {
  const theme = useTheme();
  const update = useUpdatePlan();
  const remove = useDeletePlan();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(plan.title);
  const isDone = plan.done_at !== null;
  const who = (w: PlanInfo['added_by']) => (w === 'me' ? 'you' : w === 'partner' ? partner : 'a deleted account');

  if (editing) {
    return (
      <Card>
        <TextField label="Plan" value={title} onChangeText={setTitle} maxLength={80} autoFocus />
        {update.error ? <Notice message={update.error.message} /> : null}
        <Button
          title="Save"
          loading={update.isPending}
          disabled={!title.trim()}
          onPress={() => update.mutate({ id: plan.id, body: { title: title.trim() } }, { onSuccess: () => setEditing(false) })}
        />
        <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
      </Card>
    );
  }

  return (
    <View style={[styles.row, { opacity: isDone ? 0.75 : 1 }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={isDone ? `Bring back ${plan.title}` : `Tick off ${plan.title}`}
        accessibilityState={{ checked: isDone }}
        onPress={() => update.mutate({ id: plan.id, body: { done: !isDone } })}
        style={[styles.check, { borderColor: theme.border, backgroundColor: isDone ? theme.mint : theme.surface }]}
      >
        {isDone ? <Text style={[styles.checkMark, { color: theme.text }]}>✓</Text> : null}
      </Pressable>
      <Pressable accessibilityLabel={`Edit ${plan.title}`} onPress={() => setEditing(true)} style={styles.rowText}>
        <AppText variant="hand" style={[styles.planTitle, isDone && styles.struck]}>
          {kindEmoji(plan.kind)} {plan.title}
        </AppText>
        <AppText variant="small" color="textSecondary">
          {isDone && plan.done_at
            ? `Done ${formatDate(plan.done_at)} · ticked off by ${who(plan.done_by)}`
            : `Added by ${who(plan.added_by)}`}
        </AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${plan.title}`} hitSlop={8} onPress={() => remove.mutate(plan.id)}>
        <AppText color="textSecondary">✕</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.four },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  kind: {
    width: 44,
    height: 44,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 19,
    borderBottomRightRadius: 22,
    borderBottomLeftRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  kindOn: { transform: [{ rotate: '-6deg' }] },
  kindEmoji: { fontSize: 20 },
  doneHeader: { marginTop: Spacing.two },
  // A line in a notebook: no box, just a hand-drawn checkbox and the words.
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 52, paddingVertical: Spacing.one },
  check: {
    width: 32,
    height: 32,
    borderWidth: 2.5,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 5,
    borderBottomLeftRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: { fontFamily: Fonts.handBold, fontSize: 25, lineHeight: 28 },
  checkMark: { fontSize: 17, fontWeight: '900' },
  rowText: { flex: 1, gap: Spacing.half },
  struck: { textDecorationLine: 'line-through' },
});
