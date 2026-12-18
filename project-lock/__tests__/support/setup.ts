import { configure } from '@testing-library/react-native';

import { resetClientForTests } from '@/api/client';

import { phone } from './fake-notifications';
import { picker } from './fake-photos';
import { seedStoredTokens } from './memory-storage';

// The real token storage needs the phone's keychain; tests use memory.
jest.mock('@/auth/token-storage', () => require('./memory-storage'));

// The phone's notification system (see fake-notifications.ts).
jest.mock('expo-notifications', () => require('./fake-notifications').notificationsModule);
jest.mock('expo-device', () => require('./fake-notifications').deviceModule);
jest.mock('@/notifications/prompt-flag', () => require('./fake-notifications').promptFlagModule);

// The photo picker (see fake-photos.ts).
jest.mock('@/photos/pick', () => require('./fake-photos').pickModule);

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

// The first render of a run also compiles the whole app, which can take over the default 1 s.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  resetClientForTests();
  seedStoredTokens(null);
  phone.reset();
  picker.reset();
});
