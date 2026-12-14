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
import { codeErrorMessage } from '@/lib/code-errors';
import { toFormErrors } from '@/lib/form-errors';

/** Forgot password: phone number, then the code and a new password. Success logs you in. */
export default function ForgotPasswordScreen() {
  const [phone, setPhone] = useState('');
  const [codeStep, setCodeStep] = useState<{ resendIn: number } | null>(null);

  if (codeStep) {
    return <NewPasswordStep phone={phone} resendIn={codeStep.resendIn} onBack={() => setCodeStep(null)} />;
  }
  return <PhoneStep phone={phone} onChangePhone={setPhone} onSent={(resendIn) => setCodeStep({ resendIn })} />;
}

function PhoneStep({
  phone,
  onChangePhone,
  onSent,
}: {
  phone: string;
  onChangePhone: (phone: string) => void;
  onSent: (resendIn: number) => void;
}) {
  const theme = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setFormError(null);
    if (!phone.trim()) {
      setError('Enter your phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const sent = await authApi.passwordResetCode({ phone });
      onSent(sent.resend_in);
    } catch (err) {
      const result = toFormErrors(err, ['phone'] as const, { INVALID_PHONE: 'phone' });
      setError(result.fieldErrors.phone ?? null);
      setFormError(result.formError);
      setSubmitting(false);
    }
  }

  return (
    <Screen footer={<Button title="Send code" onPress={submit} loading={submitting} />}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Forgot your password?
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        Enter your phone number and we&apos;ll text you a code to set a new one.
      </Text>
      {formError ? <Notice message={formError} /> : null}
      <TextField
        label="Phone number"
        value={phone}
        onChangeText={(text) => {
          onChangePhone(text);
          setError(null);
        }}
        error={error}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
    </Screen>
  );
}

function NewPasswordStep({ phone, resendIn, onBack }: { phone: string; resendIn: number; onBack: () => void }) {
  const theme = useTheme();
  const { resetPassword } = useAuth();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const missingCode = code.trim() ? null : 'Enter the code.';
    const shortPassword = password.length >= 8 ? null : 'Use at least 8 characters.';
    setCodeError(missingCode);
    setPasswordError(shortPassword);
    setFormError(null);
    if (missingCode || shortPassword) return;

    setSubmitting(true);
    try {
      await resetPassword({ phone, code, new_password: password }); // logs in: the root layout switches
    } catch (err) {
      setSubmitting(false);
      const message = codeErrorMessage(err);
      if (message) {
        setCodeError(message);
      } else {
        const result = toFormErrors(err, ['new_password'] as const);
        setPasswordError(result.fieldErrors.new_password ?? null);
        setFormError(result.formError);
      }
    }
  }

  return (
    <Screen footer={<Button title="Save new password" onPress={submit} loading={submitting} />}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Check your phone
      </Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>
        If {phone} has an account, we sent it a code.
      </Text>
      {formError ? <Notice message={formError} /> : null}
      <CodeField
        value={code}
        onChangeText={(text) => {
          setCode(text);
          setCodeError(null);
        }}
        error={codeError}
      />
      <TextField
        label="New password"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setPasswordError(null);
        }}
        error={passwordError}
        hint="At least 8 characters. You'll be logged out on your other devices."
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <ResendCode
        initialWait={resendIn}
        onResend={() => authApi.passwordResetCode({ phone })}
        onSent={() => {
          setCode('');
          setCodeError(null);
        }}
      />
      <Button title="Change number" variant="secondary" onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: 700 },
  body: { fontSize: 17, lineHeight: 24 },
});
