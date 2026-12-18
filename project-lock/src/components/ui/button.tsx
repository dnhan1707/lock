import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { Fonts, PaperShadow, Spacing, Wobbly } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = {
  title: string;
  onPress: () => void;
  /** primary: the one main action. secondary: other actions. danger: can't be undone. ghost: quiet links. */
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
};

/**
 * A button drawn in pencil: an ink outline with uneven corners. The main action is filled with highlighter
 * yellow; ghost buttons are underlined words.
 */
export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false, testID }: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const ghost = variant === 'ghost';
  const background = {
    primary: theme.accent,
    secondary: theme.surface,
    danger: theme.dangerSoft,
    ghost: 'transparent',
  }[variant];
  const outline = variant === 'danger' ? theme.danger : theme.border;
  const color = { primary: theme.onTint, secondary: theme.text, danger: theme.danger, ghost: theme.tint }[variant];

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        ghost ? styles.ghost : [styles.drawn, variant === 'secondary' ? Wobbly.b : Wobbly.a],
        !ghost && !inactive && !pressed && { shadowColor: theme.shadow, ...PaperShadow },
        {
          backgroundColor: background,
          borderColor: outline,
          opacity: inactive ? 0.45 : 1,
          // Pressing pushes the paper down onto its shadow.
          transform: pressed && !ghost ? [{ translateX: 2 }, { translateY: 3 }] : [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[styles.label, ghost && styles.ghostLabel, { color }]}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 56, paddingHorizontal: Spacing.four, alignItems: 'center', justifyContent: 'center' },
  drawn: { borderWidth: 2 },
  ghost: { minHeight: 44 },
  label: { fontFamily: Fonts.heavy, fontSize: 17 },
  ghostLabel: { textDecorationLine: 'underline' },
});
