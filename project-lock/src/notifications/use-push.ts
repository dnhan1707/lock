import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { dismissPrompt, promptDismissed } from './prompt-flag';
import {
  askPushPermission,
  connectPhone,
  pushPermission,
  pushSupported,
  showNotificationsWhileOpen,
  type PushPermission,
} from './push';

/**
 * Home, once the number is verified: if notifications are already allowed (logged in again, or the app
 * restarted), quietly connect this phone again. The token can change, and the backend may have forgotten it.
 */
export function useConnectPhone(ready: boolean) {
  useEffect(() => {
    if (!ready || !pushSupported()) return;
    let cancelled = false;
    pushPermission()
      .then((permission) => (permission === 'granted' && !cancelled ? connectPhone() : undefined))
      .catch(() => {}); // no notifications this time; the app works the same without them
    return () => {
      cancelled = true;
    };
  }, [ready]);
}

/**
 * While logged in (the app layout): when a notification arrives, refresh everything so the screen shows
 * the new state at once; when one is tapped, also go to the home screen.
 */
export function useNotificationListeners() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!pushSupported()) return;
    showNotificationsWhileOpen();
    const refresh = () => queryClient.invalidateQueries();
    const received = Notifications.addNotificationReceivedListener(refresh);
    const tapped = Notifications.addNotificationResponseReceivedListener(() => {
      refresh();
      router.navigate('/');
    });
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [queryClient]);
}

/**
 * The "Turn on notifications?" card on home. Shown only on a phone that hasn't been asked yet,
 * unless the user said "Not now" before.
 */
export function usePushPrompt() {
  const [permission, setPermission] = useState<PushPermission | null>(null); // null: still checking
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!pushSupported()) return;
    let cancelled = false;
    Promise.all([pushPermission(), promptDismissed()])
      .then(([p, d]) => {
        if (cancelled) return;
        setPermission(p);
        setDismissed(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const turnOn = useCallback(async () => {
    try {
      const answer = await askPushPermission();
      setPermission(answer);
      if (answer === 'granted') await connectPhone();
    } catch {
      setPermission('denied'); // couldn't ask: don't keep showing the card
    }
  }, []);

  const notNow = useCallback(async () => {
    setDismissed(true);
    await dismissPrompt();
  }, []);

  return { show: permission === 'undetermined' && !dismissed, turnOn, notNow };
}
