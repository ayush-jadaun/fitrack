import { requireOptionalNativeModule } from 'expo-modules-core';

// These native modules are only in the iPhone build (the current Android dev build predates them).
// Their JS packages throw on import when the native side is missing, so check first, then require.

type LocalAuth = typeof import('expo-local-authentication');
type TextExtractor = typeof import('expo-text-extractor');

export function localAuth(): LocalAuth | null {
  if (!requireOptionalNativeModule('ExpoLocalAuthentication')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-local-authentication') as LocalAuth;
}

export function textExtractor(): TextExtractor | null {
  if (!requireOptionalNativeModule('ExpoTextExtractor')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-text-extractor') as TextExtractor;
}
