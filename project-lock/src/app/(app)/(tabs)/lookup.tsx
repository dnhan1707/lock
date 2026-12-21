/** Look someone up by their full phone number (versions/version3.md, "Looking someone up"). */
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { lookupApi } from '@/api/endpoints';
import { PublicProfileCard } from '@/components/public-profile';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { TextField } from '@/components/ui/text-field';
import { AppText, Title } from '@/components/ui/text';
import { toFormErrors } from '@/lib/form-errors';

export default function LookupScreen() {
  // "See what others see" on the profile opens this with your own number, already searched.
  const params = useLocalSearchParams<{ phone?: string }>();
  const [phone, setPhone] = useState(params.phone ?? '');
  const [searched, setSearched] = useState<string | null>(params.phone ?? null);
  const [emptyError, setEmptyError] = useState(false);

  // Look up is a tab, so it may already be open when Profile sends a number: look that one up too.
  // (Checked while rendering, React's way to follow a changing input without an extra effect.)
  const [seenParam, setSeenParam] = useState(params.phone);
  if (params.phone !== seenParam) {
    setSeenParam(params.phone);
    if (params.phone) {
      setPhone(params.phone);
      setSearched(params.phone);
      setEmptyError(false);
    }
  }

  const result = useQuery({
    queryKey: ['lookup', searched],
    queryFn: () => lookupApi.lookup(searched!),
    enabled: searched !== null,
    retry: false,
  });

  function search() {
    setEmptyError(!phone.trim());
    if (phone.trim()) setSearched(phone);
  }

  const errors = result.isError
    ? toFormErrors(result.error, ['phone'] as const, { INVALID_PHONE: 'phone' })
    : { fieldErrors: {}, formError: null };
  const fieldError = emptyError ? 'Enter a phone number.' : searched === phone ? errors.fieldErrors.phone : null;

  return (
    <Screen>
      <Sticker emoji="🔎" size={88} />
      <Title center>Look someone up</Title>
      <AppText color="textSecondary" center>
        Type their full phone number to see if they&apos;re single or locked, and how long their past locks lasted.
      </AppText>
      <TextField
        label="Phone number"
        value={phone}
        onChangeText={(text) => {
          setPhone(text);
          setEmptyError(false);
        }}
        error={fieldError}
        keyboardType="phone-pad"
        autoComplete="off"
        returnKeyType="search"
        onSubmitEditing={search}
      />
      <Button title="Search" onPress={search} loading={result.isFetching} />
      {errors.formError ? <Notice message={errors.formError} /> : null}
      {result.data && !result.isFetching ? (
        result.data.profile ? (
          <PublicProfileCard profile={result.data.profile} />
        ) : (
          <Card>
            <Sticker emoji="🤷" size={88} tone="yellow" />
            <AppText variant="heading" center>
              No one on Lock has this number.
            </AppText>
          </Card>
        )
      ) : null}
    </Screen>
  );
}
