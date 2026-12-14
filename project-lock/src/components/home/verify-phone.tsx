import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { isApiError } from '@/api/client';
import { meApi } from '@/api/endpoints';
import type { MeResponse } from '@/api/types';
import { CodeField } from '@/components/code/code-field';
import { ResendCode } from '@/components/code/resend-code';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ME_KEY } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';
import { codeErrorMessage, retryAfter } from '@/lib/code-errors';

/**
 * Accounts made before Version 3 verify their number once. Until then the server refuses everything else,
 * so home shows only this.
 */
export function VerifyPhone({ me }: { me: MeResponse }) {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const [resendIn, setResendIn] = useState<number | null>(null); // null: no code asked for yet
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const done = () => queryClient.invalidateQueries({ queryKey: ME_KEY });

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      setResendIn((await meApi.phoneVerificationCode()).resend_in);
    } catch (err) {
      const wait = retryAfter(err);
      if (wait !== null) setResendIn(wait); // one was just sent: use it
      else if (isApiError(err, 'PHONE_ALREADY_VERIFIED')) await done();
      else setError(isApiError(err) ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!code.trim()) {
      setError('Enter the code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await meApi.verifyPhone(code);
      await done(); // home now shows the real screen
    } catch (err) {
      setError(codeErrorMessage(err) ?? (isApiError(err) ? err.message : 'Something went wrong.'));
      setBusy(false);
    }
  }

  return (
    <>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Verify your phone number
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        To keep using Lock, confirm that {me.phone} is yours. You only do this once.
      </Text>
      {resendIn === null ? (
        <>
          {error ? <Notice message={error} /> : null}
          <Button title="Send code" onPress={sendCode} loading={busy} />
        </>
      ) : (
        <>
          <CodeField
            value={code}
            onChangeText={(text) => {
              setCode(text);
              setError(null);
            }}
            error={error}
            onSubmitEditing={verify}
          />
          <Button title="Verify" onPress={verify} loading={busy} />
          <ResendCode
            initialWait={resendIn}
            onResend={meApi.phoneVerificationCode}
            onSent={() => {
              setCode('');
              setError(null);
            }}
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: 700 },
  body: { fontSize: 17, lineHeight: 24 },
});
