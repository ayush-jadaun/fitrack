import { TurboModuleRegistry } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

// Both need a development build made after they were added. In an older build (or Expo Go) the native side
// is missing and their JS throws on import, so check first, then require; callers fall back when null.

type Stt = typeof import('expo-speech-recognition');
type AudioApi = typeof import('react-native-audio-api');

let stt: Stt | null | undefined;
let audio: AudioApi | null | undefined;

export function speechRecognition(): Stt | null {
  if (stt !== undefined) return stt;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    stt = requireOptionalNativeModule('ExpoSpeechRecognition') ? (require('expo-speech-recognition') as Stt) : null;
  } catch {
    stt = null;
  }
  return stt;
}

export function audioApi(): AudioApi | null {
  if (audio !== undefined) return audio;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    audio = TurboModuleRegistry.get('AudioAPIModule') ? (require('react-native-audio-api') as AudioApi) : null;
  } catch {
    audio = null;
  }
  return audio;
}
