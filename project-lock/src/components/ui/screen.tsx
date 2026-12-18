import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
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

/** Faint ruled lines behind everything, like a notebook page. They stay put while the content scrolls. */
function RuledPaper({ color }: { color: string }) {
  return (
    <View testID="ruled-paper" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no" style={styles.paper}>
      {Array.from({ length: LINES }, (_, i) => (
        <View key={i} style={[styles.line, { top: (i + 1) * LINE_GAP, backgroundColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  paper: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  line: { position: 'absolute', left: 0, right: 0, height: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.four, paddingVertical: Spacing.four },
  centered: { justifyContent: 'center' },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.three },
  footer: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.two },
});
