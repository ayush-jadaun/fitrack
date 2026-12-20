import { Platform } from 'react-native';

/** Dreamwalker "graphite" tokens (from Dreamwalker's theme.css). Meaning is fixed:
 *  att (amber) = needs you, err (red) = can't be undone / error, acc (cyan) = live / acting. */
export const dw = {
  bg: '#0e1013', surf: '#14171b', surf2: '#1a1e23', line: '#1f242a', line2: '#2a3038',
  tx: '#e6e8eb', tx2: '#a2a9b2', tx3: '#7c848e',
  acc: '#7fd3e6', att: '#f2b54a', err: '#f0705a',
  attWash: 'rgba(242,181,74,0.08)', accWash: 'rgba(127,211,230,0.18)',
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

export const dwHeader = {
  headerStyle: { backgroundColor: dw.bg }, headerTintColor: dw.tx, headerShadowVisible: false,
  contentStyle: { backgroundColor: dw.bg },
} as const;
