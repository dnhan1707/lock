/**
 * Push notifications (versions/version4.md, part 1).
 *
 * The phone gets a push token (its address on Expo's push service) and the app sends it to the backend
 * with PUT /me/push-token. The backend then sends notifications through Expo when something happens.
 * Notifications only work in a real build on a real phone: not on the web, not in a simulator.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { meApi } from '@/api/endpoints';

export type PushPermission = 'granted' | 'denied' | 'undetermined';

export function pushSupported(): boolean {
  return Platform.OS !== 'web' && Device.isDevice;
}

// The token this phone registered, so logging out can tell the backend to forget it.
let registeredToken: string | null = null;

export function registeredPushToken(): string | null {
  return registeredToken;
}

export function forgetRegisteredPushToken(): void {
  registeredToken = null;
}

export async function pushPermission(): Promise<PushPermission> {
  return (await Notifications.getPermissionsAsync()).status as PushPermission;
}

/** Shows the phone's own "Allow notifications?" popup (once: after an answer the phone won't show it again). */
export async function askPushPermission(): Promise<PushPermission> {
  if (Platform.OS === 'android') {
    // Android needs a channel before it will ask.
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Lock',
      importance: AndroidImportance.HIGH,
    });
  }
  return (await Notifications.requestPermissionsAsync()).status as PushPermission;
}

/** Register this phone with the backend. Needs permission already granted. */
export async function connectPhone(): Promise<void> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await meApi.registerPushToken(token);
  registeredToken = token;
}

/** While the app is open, still show the notification at the top of the screen. */
export function showNotificationsWhileOpen(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
