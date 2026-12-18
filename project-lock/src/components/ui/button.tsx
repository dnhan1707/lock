import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Pencil, PencilLine } from './pencil';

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
 * A button drawn in pencil: a shaky ink outline. The main action is filled with highlighter yellow; ghost
 * buttons are words with a hand-drawn underline. The same title always gets the same drawing.
 */
export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false, testID }: ButtonProps) {
  const theme = useTheme();
  const inactive = disabled || loading;
  const ghost = variant === 'ghost';
  const fill = {
    primary: theme.accent,
    secondary: theme.surface,
    danger: theme.dangerSoft,
    ghost: undefined,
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
        ghost && styles.ghost,
        {
          opacity: inactive ? 0.45 : 1,
          // Pressing pushes the paper down onto its shadow.
          transform: pressed && !ghost ? [{ translateX: 2 }, { translateY: 3 }] : [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      {({ pressed }) => (
        <>
          {ghost ? null : (
            <Pencil
              seed={title}
              stroke={outline}
              fill={fill}
              shadow={!inactive && !pressed ? theme.shadow : undefined}
              radius={16}
            />
          )}
          {loading ? (
            <ActivityIndicator color={color} />
          ) : (
            <View>
              <Text style={[styles.label, { color }]}>{title}</Text>
              {ghost ? (
                <View style={styles.underline}>
                  <PencilLine seed={title} color={color} strokeWidth={1.5} />
                </View>
              ) : null}
            </View>
          )}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 56, paddingHorizontal: Spacing.four, alignItems: 'center', justifyContent: 'center' },
  ghost: { minHeight: 44 },
  label: { fontFamily: Fonts.heavy, fontSize: 17 },
  underline: { height: 6, marginTop: -1 },
});
