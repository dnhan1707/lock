/** The fixed choices of Version 5 (versions/version5.md). Same keys as the backend's app/core/together.py:
 * the API types reject a key the backend doesn't know. */
import type { Mood, PlanKind } from '@/api/types';

export type MoodChoice = { key: Mood; emoji: string; label: string };

export const DOING: MoodChoice[] = [
  { key: 'gaming', emoji: '🎮', label: 'Gaming' },
  { key: 'coffee', emoji: '☕', label: 'Coffee' },
  { key: 'working', emoji: '💼', label: 'Working' },
  { key: 'studying', emoji: '📚', label: 'Studying' },
  { key: 'working_out', emoji: '🏋️', label: 'Working out' },
  { key: 'cooking', emoji: '🍳', label: 'Cooking' },
  { key: 'eating', emoji: '🍜', label: 'Eating' },
  { key: 'on_the_road', emoji: '🚗', label: 'On the road' },
  { key: 'travelling', emoji: '✈️', label: 'Travelling' },
  { key: 'shopping', emoji: '🛍️', label: 'Shopping' },
  { key: 'watching', emoji: '📺', label: 'Watching something' },
  { key: 'music', emoji: '🎧', label: 'Music' },
  { key: 'sleeping', emoji: '😴', label: 'Sleeping' },
  { key: 'self_care', emoji: '🛁', label: 'Self-care' },
  { key: 'out_with_friends', emoji: '🎉', label: 'Out with friends' },
];

export const FEELING: MoodChoice[] = [
  { key: 'missing_you', emoji: '🥰', label: 'Missing you' },
  { key: 'happy', emoji: '😊', label: 'Happy' },
  { key: 'chill', emoji: '😌', label: 'Chill' },
  { key: 'tired', emoji: '🥱', label: 'Tired' },
  { key: 'stressed', emoji: '😤', label: 'Stressed' },
  { key: 'sick', emoji: '🤒', label: 'Sick' },
  { key: 'need_a_hug', emoji: '🥺', label: 'Need a hug' },
  { key: 'excited', emoji: '🤩', label: 'Excited' },
];

const ALL = [...DOING, ...FEELING];

export function moodChoice(key: Mood): MoodChoice {
  return ALL.find((m) => m.key === key) ?? { key, emoji: '💭', label: key };
}

export const PLAN_KINDS: { key: PlanKind; emoji: string; label: string }[] = [
  { key: 'food', emoji: '🍽️', label: 'Food' },
  { key: 'trip', emoji: '✈️', label: 'Trip' },
  { key: 'watch', emoji: '🎬', label: 'Watch' },
  { key: 'outdoors', emoji: '🏞️', label: 'Outdoors' },
  { key: 'make', emoji: '🎨', label: 'Make something' },
  { key: 'event', emoji: '🎟️', label: 'Event' },
  { key: 'other', emoji: '💫', label: 'Other' },
];

export function kindEmoji(kind: PlanKind): string {
  return PLAN_KINDS.find((k) => k.key === kind)?.emoji ?? '💫';
}
