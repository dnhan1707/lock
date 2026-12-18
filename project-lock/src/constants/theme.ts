/**
 * The look of the app: a sketchbook. Cream ruled paper, pencil-ink outlines with uneven hand-drawn corners,
 * handwriting (Caveat) for headings and names, a clean rounded font (Nunito) for everything you read,
 * highlighter yellow for the main action, sticky notes and washi tape for the cute bits.
 * Dark mode is chalk on a dark page. Change a value here and every screen follows.
 */

import '@/global.css';

export const Colors = {
  light: {
    /** Pencil ink: text and outlines. */
    text: '#3B3A4A',
    textSecondary: '#6B6878',
    /** The paper. */
    background: '#FBF6EA',
    /** Ruled lines on the paper. */
    rule: '#DCE2EE',
    /** Cards and raised things: a fresh sheet. */
    surface: '#FFFDF7',
    /** Inputs, secondary buttons, soft panels. */
    backgroundElement: '#F3ECDC',
    border: '#3B3A4A',
    /** Links and small accents (deep pink, readable on paper). */
    tint: '#B83A60',
    /** Pink sticky notes and highlights. */
    tintSoft: '#FFD3DC',
    /** Text on a highlighter (primary) button. */
    onTint: '#3B3A4A',
    /** Highlighter yellow: the main action. */
    accent: '#FFD666',
    /** Yellow sticky notes. */
    accentSoft: '#FFF1B8',
    /** Green sticky notes, "done". */
    mint: '#D6F0DC',
    /** Blue sticky notes, tape. */
    sky: '#D9ECFF',
    danger: '#C23B3B',
    dangerSoft: '#FFE1DC',
    success: '#2E7D4F',
    shadow: '#3B3A4A',
  },
  dark: {
    /** Chalk. */
    text: '#F3EFE6',
    textSecondary: '#B9B4C4',
    background: '#23222B',
    rule: '#2F2E39',
    surface: '#2C2B36',
    backgroundElement: '#363542',
    border: '#E8E3D8',
    tint: '#FF9DB5',
    tintSoft: '#4A2E3A',
    onTint: '#23222B',
    accent: '#FFD666',
    accentSoft: '#4A4128',
    mint: '#24402E',
    sky: '#243447',
    danger: '#FF8A80',
    dangerSoft: '#4A2624',
    success: '#7FD6A0',
    shadow: '#000000',
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };
export type ThemeColor = keyof ThemeColors;

/**
 * Loaded in src/app/_layout.tsx. A custom font needs one family name per weight
 * (fontWeight alone does not switch weights on Android).
 * Nunito for reading; Caveat (handwriting) only for headings, names, notes and stickers: long handwritten
 * text is hard to read.
 */
export const Fonts = {
  regular: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
  hand: 'Caveat_500Medium',
  handBold: 'Caveat_700Bold',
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

/**
 * Uneven corners, so a box looks drawn by hand rather than by a ruler. Two shapes, so neighbours differ.
 * (Phones can't draw elliptical corners like the web's "255px 15px / 15px 255px", so each corner just
 * gets its own size.)
 */
export const Wobbly = {
  a: { borderTopLeftRadius: 22, borderTopRightRadius: 8, borderBottomRightRadius: 26, borderBottomLeftRadius: 10 },
  b: { borderTopLeftRadius: 9, borderTopRightRadius: 24, borderBottomRightRadius: 11, borderBottomLeftRadius: 25 },
} as const;

/** A flat, offset "paper" shadow instead of a soft blur. */
export const PaperShadow = {
  shadowOpacity: 0.14,
  shadowRadius: 0,
  shadowOffset: { width: 2, height: 4 },
  elevation: 2,
} as const;

/** Washi tape colors. */
export const TapeColors = ['rgba(244,166,184,0.7)', 'rgba(150,200,240,0.7)', 'rgba(255,214,102,0.75)', 'rgba(159,212,173,0.75)'] as const;

export const MaxContentWidth = 480;

/** Pastel backgrounds for people's initials, picked by name so a person always gets the same one. */
export const AvatarColors = ['#FFD3DC', '#FFF1B8', '#D6F0DC', '#D9ECFF', '#E7D9FF', '#FFDCC2'] as const;
