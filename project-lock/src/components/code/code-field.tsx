import { TextField } from '@/components/ui/text-field';

type CodeFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  error?: string | null;
  onSubmitEditing?: () => void;
};

/** The box where the user types the code they received. */
export function CodeField({ value, onChangeText, error, onSubmitEditing }: CodeFieldProps) {
  return (
    <TextField
      label="Code"
      value={value}
      onChangeText={onChangeText}
      error={error}
      autoCapitalize="characters"
      autoCorrect={false}
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      returnKeyType="done"
      onSubmitEditing={onSubmitEditing}
    />
  );
}
