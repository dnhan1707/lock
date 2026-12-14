/**
 * The look of the app: soft, warm and friendly. Rounded font (Nunito), pill buttons, big rounded cards,
 * a strawberry-pink accent with butter-yellow highlights. Light and dark mode.
 * Change a value here and every screen follows.
 */

import '@/global.css';

export const Colors = {
  light: {
    text: '#2B1B1E',
    textSecondary: '#8C7479',
    background: '#FFF7F2',
    /** Cards and raised things. */
    surface: '#FFFFFF',
    /** Filled inputs, secondary buttons, soft panels. */
    backgroundElement: '#FCEBE5',
    border: '#F3DCD5',
    tint: '#FF4F7E',
    /** A pale wash of the accent, behind stickers and highlights. */
    tintSoft: '#FFE1EA',
    onTint: '#FFFFFF',
    accent: '#FFC94D',
    accentSoft: '#FFF1C9',
    danger: '#E5484D',
    dangerSoft: '#FFE3E1',
    success: '#2BAE6E',
    shadow: '#C26B7E',
  },
  dark: {
    text: '#FFF2EE',
    textSecondary: '#C2A9AE',
    background: '#1B1315',
    surface: '#271C1F',
    backgroundElement: '#33252A',
    border: '#44333A',
    tint: '#FF7099',
    tintSoft: '#4A2632',
    onTint: '#2B1B1E',
    accent: '#FFD36E',
    accentSoft: '#45391F',
    danger: '#FF6B70',
    dangerSoft: '#4A2426',
    success: '#4CC98A',
    shadow: '#000000',
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };
export type ThemeColor = keyof ThemeColors;

/**
 * Nunito, loaded in src/app/_layout.tsx. A custom font needs one family name per weight
 * (fontWeight alone does not switch weights on Android).
 */
export const Fonts = {
  regular: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
} as const;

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
  small: 12,
  medium: 18,
  large: 28,
  pill: 999,
} as const;

export const MaxContentWidth = 480;

/** Pastel backgrounds for people's initials, picked by name so a person always gets the same one. */
export const AvatarColors = ['#FFD3DF', '#FFE7A8', '#CDEBD8', '#D6E4FF', '#E7D9FF', '#FFDCC2'] as const;
