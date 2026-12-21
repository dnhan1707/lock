import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { useContext, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { linePath } from '@/lib/pencil';

type ScreenProps = {
  children: ReactNode;
  /** Vertically center the content (welcome, results). Default: top-aligned (forms). */
  centered?: boolean;
  /** Pinned to the bottom, outside the scroll area (main buttons). */
  footer?: ReactNode;
};

/** The frame of every screen: ruled paper, safe areas, keyboard avoidance, scrolling, and a readable max width. */
export function Screen({ children, centered = false, footer }: ScreenProps) {
  const theme = useTheme();
  // On a tab, the tab bar already keeps clear of the phone's bottom edge: don't leave that gap twice.
  const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;
  const edges = tabBarHeight > 0 ? (['top', 'left', 'right'] as const) : (['top', 'left', 'right', 'bottom'] as const);
  return (
    <SafeAreaView edges={edges} style={[styles.safe, { backgroundColor: theme.background }]}>
      <RuledPaper color={theme.rule} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, centered && styles.centered]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.content}>{children}</View>
        </ScrollView>
        {footer ? <View style={[styles.content, styles.footer]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const LINE_GAP = 32;
const LINES = 60; // enough for the tallest screens; extra ones are cut off

/**
 * Faint ruled lines behind everything, like a notebook page, each drawn by hand so it isn't ruler-straight.
 * They stay put while the content scrolls.
 */
function RuledPaper({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  return (
    <View
      testID="ruled-paper"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.paper}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <Svg width={width} height={(LINES + 1) * LINE_GAP}>
          {Array.from({ length: LINES }, (_, i) => (
            <Path
              key={i}
              testID="ruled-line"
              d={linePath(width, (i + 1) * LINE_GAP, { seed: i + 1, wobble: 0.7 })}
              stroke={color}
              strokeWidth={1}
              fill="none"
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  paper: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.four, paddingVertical: Spacing.four },
  centered: { justifyContent: 'center' },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.three },
  footer: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.two },
});
