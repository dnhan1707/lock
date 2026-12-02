import { Platform } from 'react-native';

/**
 * Where the backend runs. Set EXPO_PUBLIC_API_URL in .env to override (see .env.example):
 * - iOS simulator and web reach your computer at localhost.
 * - The Android emulator reaches it at 10.0.2.2.
 * - A real phone needs your computer's LAN IP, for example http://192.168.1.20:8000.
 */
const fallback = Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || fallback).replace(/\/+$/, '');

/** How often the waiting screen asks the server whether the invite was answered (v1 has no push). */
export const INVITE_POLL_MS = 3000;
