import { SvgXml } from 'react-native-svg';
import { useColors } from '../theme';
import { illustrationSvg, secondary, type IllustrationName } from './data';

/** Empty-state / onboarding art in the active theme's accents. */
export function Illustration({ name, size = 180 }: { name: IllustrationName; size?: number }) {
  const c = useColors();
  return <SvgXml xml={illustrationSvg(name, { a: c.accent, a2: secondary(c.accent, c.accent2) })} width={size} height={size} />;
}
