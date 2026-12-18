/** Add or edit a wish (versions/version5.md, part 2). `?id=` edits an existing one. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import type { RawBody } from '@/api/client';
import { togetherApi } from '@/api/endpoints';
import type { WishInfo } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { AppText, Title } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useDeleteWish, useMyWishes, useRemoveWishPhoto } from '@/hooks/use-together';
import { useTheme } from '@/hooks/use-theme';
import { pickPhoto } from '@/photos/pick';
import { photoSource } from '@/photos/source';

export default function WishEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const wishes = useMyWishes();
  const existing = id ? wishes.data?.find((w) => w.id === id) : undefined;

  if (id && wishes.isPending) {
    return (
      <Screen>
        <AppText color="textSecondary">Loading…</AppText>
      </Screen>
    );
  }
  if (id && !existing) {
    return (
      <Screen>
        <Notice message="This wish is gone." />
      </Screen>
    );
  }
  return <WishForm key={existing?.id ?? 'new'} existing={existing} />;
}

function WishForm({ existing }: { existing?: WishInfo }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const remove = useDeleteWish();
  const removePhoto = useRemoveWishPhoto();
  const [title, setTitle] = useState(existing?.title ?? '');
  const [link, setLink] = useState(existing?.link ?? '');
  const [price, setPrice] = useState(existing?.price ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [starred, setStarred] = useState(existing?.starred ?? false);
  const [photo, setPhoto] = useState<RawBody | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const fields = { title: title.trim(), link: link.trim() || null, price: price.trim() || null, note: note.trim() || null, starred };
      const wish = existing ? await togetherApi.updateWish(existing.id, fields) : await togetherApi.addWish(fields);
      if (photo) await togetherApi.setWishPhoto(wish.id, photo);
    },
    onSuccess: () => router.back(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['wishes'] }),
  });

  async function choosePhoto() {
    setPickError(null);
    try {
      const picked = await pickPhoto('library');
      if (picked) setPhoto(picked);
    } catch (error) {
      setPickError(error instanceof Error ? error.message : 'Could not open your photos.');
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button title={existing ? 'Save' : 'Add wish'} loading={save.isPending} disabled={!title.trim()} onPress={() => save.mutate()} />
          {existing ? (
            <Button
              title="Delete wish"
              variant="ghost"
              loading={remove.isPending}
              onPress={() => remove.mutate(existing.id, { onSuccess: () => router.back() })}
            />
          ) : null}
        </>
      }
    >
      <View style={styles.container}>
        <Title>{existing ? 'Edit wish' : 'New wish ✨'}</Title>
        <TextField label="What do you wish for?" placeholder="Lego flowers" value={title} onChangeText={setTitle} maxLength={80} />
        <TextField
          label="Link (optional)"
          placeholder="https://…"
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={500}
        />
        <TextField label="Price (optional)" placeholder="$25" value={price} onChangeText={setPrice} maxLength={20} />
        <TextField label="Note (optional)" placeholder="the orchid one, please" value={note} onChangeText={setNote} maxLength={200} multiline />

        <View style={[styles.starRow, { backgroundColor: theme.surface }]}>
          <AppText variant="bodyStrong" style={styles.flex}>
            ⭐ Really want
          </AppText>
          <Switch
            accessibilityLabel="Really want"
            value={starred}
            onValueChange={setStarred}
            trackColor={{ true: theme.tint, false: theme.backgroundElement }}
          />
        </View>

        <Card>
          <AppText variant="heading">Photo</AppText>
          {existing?.photo_url && !photo ? (
            <Image accessible accessibilityLabel="Wish photo" source={{ uri: photoSource(existing.photo_url) }} style={styles.photo} contentFit="cover" />
          ) : null}
          {photo ? <AppText color="success">📸 Photo ready, it will be added when you save.</AppText> : null}
          <Button title={existing?.photo_url || photo ? 'Choose another photo' : 'Add a photo'} variant="secondary" onPress={choosePhoto} />
          {existing?.photo_url && !photo ? (
            <Button title="Remove photo" variant="ghost" loading={removePhoto.isPending} onPress={() => removePhoto.mutate(existing.id)} />
          ) : null}
          {pickError ? <Notice message={pickError} /> : null}
        </Card>

        {save.error ? <Notice message={save.error.message} /> : null}
        {remove.error ? <Notice message={remove.error.message} /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.three },
  flex: { flex: 1 },
  starRow: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.medium, padding: Spacing.three },
  photo: { width: '100%', aspectRatio: 1, borderRadius: Radius.medium },
});
