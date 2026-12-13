import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useTheme } from '@/hooks/use-theme';
import { toFormErrors } from '@/lib/form-errors';

const FIELDS = ['phone', 'password', 'first_name', 'last_name'] as const;
type Field = (typeof FIELDS)[number];

export default function SignUpScreen() {
  const theme = useTheme();
  const { signUp } = useAuth();
  const [values, setValues] = useState<Record<Field, string>>({ phone: '', password: '', first_name: '', last_name: '' });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (field: Field) => (text: string) => {
    setValues((v) => ({ ...v, [field]: text }));
    setFieldErrors((e) => ({ ...e, [field]: undefined }));
  };

  async function submit() {
    // Quick checks before calling the server. The server checks again and has the final say.
    const errors: Partial<Record<Field, string>> = {};
    if (!values.phone.trim()) errors.phone = 'Enter your phone number.';
    if (values.password.length < 8) errors.password = 'Use at least 8 characters.';
    if (!values.first_name.trim()) errors.first_name = 'Enter your first name.';
    if (!values.last_name.trim()) errors.last_name = 'Enter your last name.';
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await signUp(values); // on success the root layout switches to the app
    } catch (error) {
      const result = toFormErrors(error, FIELDS, { PHONE_TAKEN: 'phone', INVALID_PHONE: 'phone' });
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      setSubmitting(false);
    }
  }

  return (
    <Screen footer={<Button title="Create account" onPress={submit} loading={submitting} />}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Create your account
      </Text>
      {formError ? <Notice message={formError} /> : null}
      <TextField
        label="Phone number"
        value={values.phone}
        onChangeText={set('phone')}
        error={fieldErrors.phone}
        hint="US numbers can be typed as is. Otherwise start with +country code."
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="(415) 555-0100"
      />
      <TextField
        label="Password"
        value={values.password}
        onChangeText={set('password')}
        error={fieldErrors.password}
        hint="At least 8 characters."
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <TextField
        label="First name"
        value={values.first_name}
        onChangeText={set('first_name')}
        error={fieldErrors.first_name}
        autoComplete="given-name"
        textContentType="givenName"
      />
      <TextField
        label="Last name"
        value={values.last_name}
        onChangeText={set('last_name')}
        error={fieldErrors.last_name}
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Link href="/sign-in" replace style={[styles.link, { color: theme.tint }]}>
        Already have an account? Sign in
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: 700 },
  link: { fontSize: 16, textAlign: 'center', paddingVertical: 8 },
});
