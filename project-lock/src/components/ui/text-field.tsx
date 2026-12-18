import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Pencil } from './pencil';

type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string | null;
  hint?: string;
};

/** A shaky pencil box on a fresh sheet. The outline turns pink while typing, red when something is wrong. */
export function TextField({ label, error, hint, onFocus, onBlur, ...inputProps }: TextFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? theme.danger : focused ? theme.tint : theme.border;
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <View>
        <Pencil seed={label} stroke={borderColor} fill={theme.surface} radius={12} />
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={`${theme.textSecondary}99`}
          selectionColor={theme.tint}
          style={[styles.input, { color: theme.text }]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...inputProps}
        />
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.small, { color: theme.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[styles.small, { color: theme.textSecondary }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Spacing.two },
  label: { fontFamily: Fonts.heavy, fontSize: 15, marginLeft: Spacing.one },
  input: {
    minHeight: 56,
    paddingHorizontal: Spacing.three,
    fontFamily: Fonts.bold,
    fontSize: 17,
  },
  small: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20, marginLeft: Spacing.one },
});
