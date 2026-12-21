import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { PaperShadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { Pencil } from './pencil';
import { Tape } from './tape';

type Tone = 'plain' | 'pink' | 'yellow' | 'mint' | 'sky';

/**
 * A sheet on the page. Plain: a fresh sheet with a shaky pencil outline. A colored tone is a sticky note
 * (no outline, a little tilted) held on with washi tape.
 */
export function Card({ children, tone = 'plain', tilt }: { children: ReactNode; tone?: Tone; tilt?: number }) {
  const theme = useTheme();
  const sticky = tone !== 'plain';
  const backgroundColor = { plain: theme.surface, pink: theme.tintSoft, yellow: theme.accentSoft, mint: theme.mint, sky: theme.sky }[tone];
  const rotate = tilt ?? (sticky ? 0.8 : -0.4);
  return (
    <View
      style={[
        styles.card,
        sticky && [styles.sticky, { backgroundColor, shadowColor: theme.shadow }],
        { transform: [{ rotate: `${rotate}deg` }] },
      ]}
    >
      {sticky ? (
        <Tape color={tone === 'pink' ? 1 : 0} side="right" tilt={4} />
      ) : (
        <Pencil stroke={theme.border} fill={backgroundColor} shadow={theme.shadow} radius={18} double />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.four, gap: Spacing.three },
  // A sticky note is cut paper: straight edges, the flat paper shadow.
  sticky: { borderRadius: 3, ...PaperShadow },
});
