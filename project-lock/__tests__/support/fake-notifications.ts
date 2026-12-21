/**
 * Stands in for the phone's notification system (expo-notifications) and for "is this a real phone".
 *
 *   phone.permission = 'undetermined';   // what the phone says before asking
 *   phone.answer = 'granted';            // what the user picks in the popup
 *   phone.receive();  phone.tap();       // a notification arrives / is tapped
 *
 * Default: notifications are not allowed, so screens that don't care never see the card or call the API.
 */
type Permission = 'granted' | 'denied' | 'undetermined';
type Listener = (event: unknown) => void;

export const phone = {
  isDevice: true,
  permission: 'denied' as Permission,
  answer: 'granted' as Permission,
  token: 'ExponentPushToken[this-phone]',
  dismissed: false, // "Not now" saved on this phone
  asked: 0,
  received: new Set<Listener>(),
  tapped: new Set<Listener>(),
  receive() {
    this.received.forEach((listener) => listener({}));
  },
  tap() {
    this.tapped.forEach((listener) => listener({}));
  },
  reset() {
    this.isDevice = true;
    this.permission = 'denied';
    this.answer = 'granted';
    this.token = 'ExponentPushToken[this-phone]';
    this.dismissed = false;
    this.asked = 0;
    this.received.clear();
    this.tapped.clear();
  },
};

function listen(set: Set<Listener>, listener: Listener) {
  set.add(listener);
  return { remove: () => set.delete(listener) };
}

export const notificationsModule = {
  AndroidImportance: { HIGH: 4 },
  getPermissionsAsync: async () => ({ status: phone.permission }),
  requestPermissionsAsync: async () => {
    phone.asked += 1;
    if (phone.permission === 'undetermined') phone.permission = phone.answer;
    return { status: phone.permission };
  },
  setNotificationChannelAsync: async () => null,
  setNotificationHandler: () => {},
  getExpoPushTokenAsync: async () => ({ type: 'expo', data: phone.token }),
  addNotificationReceivedListener: (listener: Listener) => listen(phone.received, listener),
  addNotificationResponseReceivedListener: (listener: Listener) => listen(phone.tapped, listener),
};

export const deviceModule = {
  get isDevice() {
    return phone.isDevice;
  },
};

export const promptFlagModule = {
  promptDismissed: async () => phone.dismissed,
  dismissPrompt: async () => {
    phone.dismissed = true;
  },
};
