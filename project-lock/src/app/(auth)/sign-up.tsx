import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { authApi } from '@/api/endpoints';
import { useAuth } from '@/auth/auth-context';
import { CodeField } from '@/components/code/code-field';
import { ResendCode } from '@/components/code/resend-code';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useTheme } from '@/hooks/use-theme';
import { codeErrorMessage, retryAfter } from '@/lib/code-errors';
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
  // Step 2: the code screen. Holds resend_in from the server; null while on the form.
  const [codeStep, setCodeStep] = useState<{ resendIn: number } | null>(null);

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
      const sent = await authApi.signupCode({ phone: values.phone });
      setCodeStep({ resendIn: sent.resend_in });
    } catch (error) {
      // A code was sent a moment ago (the user went back and pressed again): that code still works.
      const wait = retryAfter(error);
      if (wait !== null) {
        setCodeStep({ resendIn: wait });
      } else {
        const result = toFormErrors(error, FIELDS, { PHONE_TAKEN: 'phone', INVALID_PHONE: 'phone' });
        setFieldErrors(result.fieldErrors);
        setFormError(result.formError);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (codeStep) {
    return (
      <SignUpCode
        phone={values.phone}
        resendIn={codeStep.resendIn}
        onSubmit={(code) => signUp({ ...values, code })} // on success the root layout switches to the app
        onBack={(error) => {
          setCodeStep(null);
          if (error) {
            const result = toFormErrors(error, FIELDS, { PHONE_TAKEN: 'phone', INVALID_PHONE: 'phone' });
            setFieldErrors(result.fieldErrors);
            setFormError(result.formError);
          }
        }}
      />
    );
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
        hint="We'll text you a code. US numbers can be typed as is; otherwise start with +country code."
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
  body: { fontSize: 17, lineHeight: 24 },
  link: { fontSize: 16, textAlign: 'center', paddingVertical: 8 },
});

type SignUpCodeProps = {
  phone: string;
  resendIn: number;
  onSubmit: (code: string) => Promise<void>;
  /** Back to the form, with the error that sent the user there (someone else took the number), if any. */
  onBack: (error?: unknown) => void;
};

function SignUpCode({ phone, resendIn, onSubmit, onBack }: SignUpCodeProps) {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!code.trim()) {
      setError('Enter the code.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(code);
    } catch (err) {
      setSubmitting(false);
      const message = codeErrorMessage(err);
      if (message) setError(message);
      else onBack(err);
    }
  }

  return (
    <Screen footer={<Button title="Create account" onPress={submit} loading={submitting} />}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Check your phone
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>Enter the code we sent to {phone}.</Text>
      <CodeField
        value={code}
        onChangeText={(text) => {
          setCode(text);
          setError(null);
        }}
        error={error}
        onSubmitEditing={submit}
      />
      <ResendCode
        initialWait={resendIn}
        onResend={() => authApi.signupCode({ phone })}
        onSent={() => {
          setCode('');
          setError(null);
        }}
      />
      <Button title="Change number" variant="secondary" onPress={() => onBack()} />
    </Screen>
  );
}
