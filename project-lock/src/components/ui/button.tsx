import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { Fonts, Radius, Spacing } from '@/constants/theme';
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

/** A big, round, squishy button. */
export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false, testID }: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const background = {
    primary: theme.tint,
    secondary: theme.backgroundElement,
    danger: theme.danger,
    ghost: 'transparent',
  }[variant];
  const color = { primary: theme.onTint, secondary: theme.text, danger: '#FFFFFF', ghost: theme.tint }[variant];
  const raised = variant === 'primary' || variant === 'danger';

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
        variant === 'ghost' && styles.ghost,
        raised && !inactive && { shadowColor: background, ...styles.shadow },
        {
          backgroundColor: background,
          opacity: inactive ? 0.45 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      {loading ? <ActivityIndicator color={color} /> : <Text style={[styles.label, { color }]}>{title}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { minHeight: 44 },
  shadow: { shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  label: { fontFamily: Fonts.heavy, fontSize: 17 },
});
