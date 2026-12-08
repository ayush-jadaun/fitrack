import { useColorScheme } from 'react-native';
import { useSettings } from '@/hooks/useSettings';

const dark = {
  bg: '#0A0A0B',
  surface: '#141416',
  surface2: '#1E1E21',
  border: '#3A3A42',
  line: '#26262B', // quiet card edge: visible, not loud
  text: '#F4F4F5',
  muted: '#9A9AA2',
  accent: '#C6F432', // lime
  accentText: '#0A0A0B',
  protein: '#4FC3F7',
  carbs: '#FFB74D',
  fat: '#F06292',
  danger: '#FF5A5F',
  good: '#4ADE80',
  warn: '#FACC15',
};

const light: typeof dark = {
  bg: '#FFFFFF',
  surface: '#F4F4F5',
  surface2: '#E8E8EB',
  border: '#D9D9DE',
  line: '#E4E4E8',
  text: '#0A0A0B',
  muted: '#5F5F68',
  accent: '#5B8C00', // darker lime for contrast on white
  accentText: '#FFFFFF',
  protein: '#0277BD',
  carbs: '#E65100',
  fat: '#C2185B',
  danger: '#D32F2F',
  good: '#15803D',
  warn: '#A16207',
};

export type Colors = typeof dark;

export function useColors(): Colors {
  const pref = useSettings((s) => s.theme);
  const system = useColorScheme();
  const mode = pref === 'system' ? (system ?? 'dark') : pref;
  return mode === 'light' ? light : dark;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
