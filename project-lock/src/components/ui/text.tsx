import { StyleSheet, Text, type TextProps } from 'react-native';

import { Fonts, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const VARIANTS = StyleSheet.create({
  /** The big number or word a screen is about ("12 days", "Lock"). */
  // Handwriting: headings, names and short notes only. Caveat is small for its size, so it runs big.
  display: { fontFamily: Fonts.handBold, fontSize: 52, lineHeight: 56 },
  title: { fontFamily: Fonts.handBold, fontSize: 40, lineHeight: 44 },
  heading: { fontFamily: Fonts.handBold, fontSize: 28, lineHeight: 32 },
  /** A handwritten note ("finally beat level 7"). */
  hand: { fontFamily: Fonts.hand, fontSize: 22, lineHeight: 26 },
  // Nunito: everything people read.
  body: { fontFamily: Fonts.regular, fontSize: 17, lineHeight: 24 },
  bodyStrong: { fontFamily: Fonts.heavy, fontSize: 17, lineHeight: 24 },
  small: { fontFamily: Fonts.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: Fonts.bold, fontSize: 15, lineHeight: 20 },
});

export type TextVariant = keyof typeof VARIANTS;

type AppTextProps = TextProps & {
  variant?: TextVariant;
  /** Text color from the theme. Default: `text`. */
  color?: ThemeColor;
  center?: boolean;
};

/** Every piece of text in the app, so the font and sizes stay consistent. */
export function AppText({ variant = 'body', color = 'text', center = false, style, ...rest }: AppTextProps) {
  const theme = useTheme();
  return (
    <Text
      style={[VARIANTS[variant], { color: theme[color] }, center && { textAlign: 'center' }, style]}
      {...rest}
    />
  );
}

/** A screen's main heading (read out as a header by screen readers). */
export function Title({ children, center }: { children: React.ReactNode; center?: boolean }) {
  return (
    <AppText accessibilityRole="header" variant="title" center={center}>
      {children}
    </AppText>
  );
}
