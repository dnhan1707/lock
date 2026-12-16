import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { Sticker } from '@/components/ui/sticker';
import { Title } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { toFormErrors } from '@/lib/form-errors';

const FIELDS = ['phone', 'password'] as const;
type Field = (typeof FIELDS)[number];

export default function SignInScreen() {
  const theme = useTheme();
  const { signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const errors: Partial<Record<Field, string>> = {};
    if (!phone.trim()) errors.phone = 'Enter your phone number.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await signIn({ phone, password });
    } catch (error) {
      const result = toFormErrors(error, FIELDS);
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      setSubmitting(false);
    }
  }

  return (
    <Screen footer={<Button title="Sign in" onPress={submit} loading={submitting} />}>
      <Sticker emoji="👋" size={88} />
      <Title center>Welcome back</Title>
      {formError ? <Notice message={formError} /> : null}
      <TextField
        label="Phone number"
        value={phone}
        onChangeText={(t) => {
          setPhone(t);
          setFieldErrors((e) => ({ ...e, phone: undefined }));
        }}
        error={fieldErrors.phone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          setFieldErrors((e) => ({ ...e, password: undefined }));
        }}
        error={fieldErrors.password}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Link href="/forgot-password" style={[styles.link, { color: theme.tint }]}>
        Forgot password?
      </Link>
      <Link href="/sign-up" replace style={[styles.link, { color: theme.tint }]}>
        New here? Create an account
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  link: { fontFamily: Fonts.heavy, fontSize: 16, textAlign: 'center', paddingVertical: 8 },
});
