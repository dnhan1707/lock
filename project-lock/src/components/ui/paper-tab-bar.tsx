import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useMe } from '@/hooks/use-me';
import { useTheme } from '@/hooks/use-theme';

import { PencilLine } from './pencil';
import { AppText } from './text';

/** The picture above each tab's name. Tabs not listed here get no picture. */
const ICONS: Record<string, string> = { index: '🏠', lookup: '🔎', profile: '🙂' };

/**
 * The tab bar in the Sketchbook look: the bottom strip of the page, under a hand-drawn line, with
 * handwritten names. The open tab gets a stroke of pink highlighter (like the wishlist tabs).
 *
 * Hidden while the account still has to verify its phone number: the server refuses everything else
 * until then, so the other tabs would only show errors.
 */
export function PaperTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const theme = useTheme();
  const me = useMe();
  if (me.data?.phone_verified === false) return null;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: theme.background, paddingBottom: Math.max(insets.bottom, Spacing.two) }]}
    >
      <View style={styles.line}>
        <PencilLine color={theme.border} seed="tab-bar" />
      </View>
      <View style={styles.row}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              onPress={onPress}
              style={({ pressed }) => [styles.tab, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
            >
              <Text style={[styles.icon, { opacity: focused ? 1 : 0.55 }]} accessibilityElementsHidden importantForAccessibility="no">
                {ICONS[route.name] ?? ''}
              </Text>
              <View>
                {focused ? (
                  <View testID="tab-bar-highlight" style={[styles.highlight, { backgroundColor: theme.tintSoft }]} />
                ) : null}
                <AppText variant="hand" color={focused ? 'text' : 'textSecondary'}>
                  {label}
                </AppText>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingTop: Spacing.one },
  line: { height: 6, marginHorizontal: Spacing.two },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, paddingTop: Spacing.one },
  icon: { fontSize: 22, lineHeight: 26 },
  highlight: { position: 'absolute', left: -6, right: -6, bottom: 4, height: 12, borderRadius: 3, transform: [{ rotate: '-1.5deg' }] },
});
