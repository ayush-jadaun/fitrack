import { useEffect, useRef, useState } from 'react';
import { Dimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useColors } from './theme';
import { TopLayer } from './glass';

// ---------- haptics: one place so the feel is consistent ----------
export const haptic = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  select: () => Haptics.selectionAsync().catch(() => {}),
  /** Something failed or was refused. */
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
  /** Heavier thud for a destructive or committing action (delete, finish). */
  heavy: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
};

/** Number that counts from its previous value to the new one (ease-out, ~0.6 s). */
export function useCountUp(value: number, ms = 600) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  const still = useReducedMotion(); // Reduce Motion: show the number, don't count
  useEffect(() => {
    if (still) { from.current = value; return; }
    const start = Date.now(), a = from.current, b = value;
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      const v = a + (b - a) * (1 - (1 - t) ** 3);
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value, ms, still]);
  return still ? value : shown;
}

// ---------- confetti: a global overlay, fired with celebrate() from anywhere ----------
let fire: (() => void) | null = null;
export function celebrate() { haptic.success(); fire?.(); }

const PIECES = 42;
function Piece({ seed, colors, h }: { seed: number; colors: string[]; h: number }) {
  const w = Dimensions.get('window').width;
  const rnd = (k: number) => { const x = Math.sin(seed * 999 + k * 77) * 10000; return x - Math.floor(x); };
  const x0 = rnd(1) * w, drift = (rnd(2) - 0.5) * 120, delay = rnd(3) * 350, dur = 1800 + rnd(4) * 900;
  const size = 6 + rnd(5) * 6, spin = (rnd(6) - 0.5) * 900;
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(delay, withTiming(1, { duration: dur, easing: Easing.out(Easing.quad) })); }, [p, delay, dur]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.8 ? 1 : 1 - (p.value - 0.8) / 0.2,
    transform: [{ translateX: x0 + drift * p.value }, { translateY: -20 + (h + 40) * p.value }, { rotate: `${spin * p.value}deg` }],
  }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, width: size, height: size * 0.5, borderRadius: 2, backgroundColor: colors[seed % colors.length] }, style]} />;
}

/** Mount once at the app root. Renders in a TopLayer (above formSheets); skipped under Reduce Motion (the haptic still fires). */
export function ConfettiHost() {
  const c = useColors();
  const still = useReducedMotion();
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    fire = () => setBurst((b) => b + 1);
    return () => { fire = null; };
  }, []);
  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(0), 3200);
    return () => clearTimeout(t);
  }, [burst]);
  if (!burst || still) return null;
  const h = Dimensions.get('window').height;
  const colors = [c.accent, c.protein, c.carbs, c.fat, c.good, '#FFFFFF'];
  return (
    <TopLayer>
      {Array.from({ length: PIECES }, (_, i) => <Piece key={`${burst}-${i}`} seed={i + burst * PIECES} colors={colors} h={h} />)}
    </TopLayer>
  );
}
