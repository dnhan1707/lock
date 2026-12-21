import { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, type TextInputProps, type TextStyle } from 'react-native';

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
          style={[styles.input, Platform.OS === 'web' && noFocusBox, { color: theme.text }]}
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

/**
 * Web only: the pencil outline turning pink already shows focus, and the browser's own straight focus box
 * would sit on top of it. ('none' isn't in React Native's types, because phones have no such box.)
 */
const noFocusBox = { outlineStyle: 'none' } as unknown as TextStyle;

const styles = StyleSheet.create({
  field: { gap: Spacing.two },
  label: { fontFamily: Fonts.heavy, fontSize: 15, marginLeft: Spacing.one },
  input: {
    // On the web, a positioned layer (the pencil drawing) paints over anything that isn't positioned, so
    // without this the paper would hide the typed text.
    position: 'relative',
    minHeight: 56,
    paddingHorizontal: Spacing.three,
    fontFamily: Fonts.bold,
    fontSize: 17,
  },
  small: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20, marginLeft: Spacing.one },
});
