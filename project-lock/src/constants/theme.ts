/**
 * App colors for light and dark mode, plus spacing and fonts.
 * Learn more: https://docs.expo.dev/guides/color-schemes/
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#14121A',
    textSecondary: '#5E5A6B',
    background: '#FFFFFF',
    backgroundElement: '#F3F1F7',
    backgroundSelected: '#E6E2EF',
    border: '#D9D4E4',
    tint: '#6B3FD9',
    onTint: '#FFFFFF',
    danger: '#C62D45',
    success: '#1F8A5B',
  },
  dark: {
    text: '#F5F3FA',
    textSecondary: '#ABA6B8',
    background: '#0E0C12',
    backgroundElement: '#1C1923',
    backgroundSelected: '#2A2633',
    border: '#3A3545',
    tint: '#A483F5',
    onTint: '#14121A',
    danger: '#FF6B81',
    success: '#4CC793',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  small: 8,
  medium: 14,
  large: 22,
} as const;

export const MaxContentWidth = 480;
