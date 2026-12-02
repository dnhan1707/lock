import { configure } from '@testing-library/react-native';

import { resetClientForTests } from '@/api/client';

import { seedStoredTokens } from './memory-storage';

// The real token storage needs the phone's keychain; tests use memory.
jest.mock('@/auth/token-storage', () => require('./memory-storage'));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
  hideAsync: jest.fn(() => Promise.resolve()),
}));

// The first render of a run also compiles the whole app, which can take over the default 1 s.
configure({ asyncUtilTimeout: 5000 });

beforeEach(() => {
  resetClientForTests();
  seedStoredTokens(null);
});
