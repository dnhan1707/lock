import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { AvatarColors, Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { photoSource } from '@/photos/source';

import { Pencil } from './pencil';

type AvatarProps = {
  /** Whose initial to show when there is no photo; also picks the pastel colour. */
  name: string;
  size?: number;
  /** A photo link from the backend. Shown instead of the initial. */
  photoUrl?: string | null;
  /** Read out for the photo, for example "Bob's photo". */
  photoLabel?: string;
  /** A small emoji in the corner: 🔒 on a partner's photo, ❤️ on a partner's initial (Version 4). */
  badge?: string;
};

/** A hand-drawn circle around someone's photo, or their initial in a pastel picked from their name. */
export function Avatar({ name, size = 72, photoUrl, photoLabel, badge }: AvatarProps) {
  const theme = useTheme();
  const color = AvatarColors[hash(name) % AvatarColors.length];
  const round = { width: size, height: size, ...blob(size) };
  return (
    <View>
      {photoUrl ? (
        <Image
          testID="avatar-photo"
          accessible
          accessibilityLabel={photoLabel ?? `${name}'s photo`}
          source={{ uri: photoSource(photoUrl) }}
          contentFit="cover"
          style={[styles.bubble, round]}
        />
      ) : (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={[styles.bubble, round, { backgroundColor: color }]}
        >
          <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
        </View>
      )}
      <Pencil shape="round" seed={name} stroke={theme.border} strokeWidth={2.2} />
      {badge ? <Badge emoji={badge} size={size} /> : null}
    </View>
  );
}

/** A heart in place of a face: someone who is locked, whose partner's photo isn't shown. */
export function HeartAvatar({ size = 72 }: { size?: number }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel="Locked"
      style={[
        styles.bubble,
        { width: size, height: size, ...blob(size), backgroundColor: theme.tintSoft, overflow: 'visible' },
      ]}
    >
      <Pencil shape="round" seed="heart" stroke={theme.border} strokeWidth={2.2} />
      <Text style={{ fontSize: size * 0.45 }}>❤️</Text>
    </View>
  );
}

function Badge({ emoji, size }: { emoji: string; size: number }) {
  const theme = useTheme();
  const badge = Math.max(22, size * 0.34);
  return (
    <View
      testID="avatar-badge"
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        styles.badge,
        { width: badge, height: badge, ...blob(badge), backgroundColor: theme.surface },
      ]}
    >
      <Pencil shape="round" seed={emoji} stroke={theme.border} />
      <Text style={{ fontSize: badge * 0.55 }}>{emoji}</Text>
    </View>
  );
}

/** Almost round, but not quite: a circle drawn by hand. */
function blob(size: number) {
  return {
    borderTopLeftRadius: size * 0.5,
    borderTopRightRadius: size * 0.42,
    borderBottomRightRadius: size * 0.5,
    borderBottomLeftRadius: size * 0.45,
  };
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

const styles = StyleSheet.create({
  bubble: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { fontFamily: Fonts.handBold, color: '#3B3A4A' },
  badge: { position: 'absolute', right: -2, bottom: -2, alignItems: 'center', justifyContent: 'center' },
});
