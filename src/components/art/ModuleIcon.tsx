import { SvgXml } from 'react-native-svg';
import { useColors } from '../theme';
import { iconSvg, secondary, type IconName } from './data';

/** Kaizen line icon. Focused adds the theme's accent2 offset copy behind the stroke (glitch look). */
export function ModuleIcon({ name, size = 24, color, focused = false }: { name: IconName; size?: number; color?: string; focused?: boolean }) {
  const c = useColors();
  return <SvgXml xml={iconSvg(name, color ?? c.accent, focused, secondary(c.accent, c.accent2))} width={size} height={size} />;
}
