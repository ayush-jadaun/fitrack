import { useEffect, useState } from 'react';
import Animated, { Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { demoImages } from '@/features/workouts/demoMap';
import { View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { toGroups, type Group } from '@/features/workouts/muscles';
import { useColors } from './theme';
import { BodyMap } from './BodyMap';
import { Row, T } from './ui';

const ALine = Animated.createAnimatedComponent(Line);
const ACircle = Animated.createAnimatedComponent(Circle);

type J = 'head' | 'sh' | 'el' | 'ha' | 'hip' | 'kn' | 'an' | 'toe' | 'ne' | 'pe' | 'sh2' | 'el2' | 'ha2' | 'hip2' | 'kn2' | 'an2';
type Pose = Partial<Record<J, [number, number]>>;
type Part = 'torso' | 'uarm' | 'farm' | 'thigh' | 'shin' | 'foot' | 'shoulders' | 'pelvis';
type Pat = { view: 'side' | 'front'; a: Pose; b: Pose; hi: Part[]; w?: 'bar' | 'db'; seat?: boolean; bench?: number[][] };

// Side view faces right. viewBox 0 -12 200 212, floor at y 190.
const STAND: Pose = { head: [100, 28], sh: [100, 52], el: [100, 82], ha: [100, 110], hip: [100, 112], kn: [101, 150], an: [100, 188], toe: [114, 190] };
const SEAT: Pose = { head: [90, 50], sh: [90, 74], hip: [90, 134], kn: [130, 134], an: [130, 176], toe: [142, 178] };
const FRONT: Pose = {
  head: [100, 28], ne: [100, 50], pe: [100, 112], sh: [86, 52], sh2: [114, 52], el: [84, 80], ha: [84, 106], el2: [116, 80], ha2: [116, 106],
  hip: [92, 112], hip2: [108, 112], kn: [92, 150], kn2: [108, 150], an: [92, 188], an2: [108, 188],
};
const up = (p: Pose, dy: number, keep: J[]) => Object.fromEntries(Object.entries(p).map(([k, [x, y]]) => [k, keep.includes(k as J) ? [x, y] : [x, y - dy]])) as Pose;

const PATTERNS: Record<string, Pat> = {
  squat: { view: 'side', a: { ...STAND, el: [90, 66], ha: [104, 54] }, b: { head: [112, 62], sh: [106, 84], el: [96, 98], ha: [110, 86], hip: [72, 142], kn: [114, 146] }, hi: ['thigh', 'shin'], w: 'bar' },
  legpress: { view: 'side', seat: true, a: { head: [52, 92], sh: [60, 110], el: [70, 132], ha: [74, 150], hip: [84, 152], kn: [104, 114], an: [132, 130], toe: [138, 118] }, b: { kn: [118, 126], an: [152, 108], toe: [158, 96] }, hi: ['thigh', 'shin'] },
  hinge: { view: 'side', a: { ...STAND, ha: [102, 108] }, b: { head: [150, 80], sh: [134, 88], el: [134, 116], ha: [134, 144], hip: [84, 114], kn: [96, 150] }, hi: ['torso', 'thigh'], w: 'bar' },
  legcurl: { view: 'side', seat: true, a: { ...SEAT, el: [96, 98], ha: [108, 116], an: [168, 136], toe: [172, 124] }, b: { an: [120, 168], toe: [128, 176] }, hi: ['shin'] },
  legext: { view: 'side', seat: true, a: { ...SEAT, el: [96, 98], ha: [108, 116], an: [124, 170], toe: [132, 178] }, b: { an: [168, 128], toe: [172, 116] }, hi: ['shin'] },
  calf: { view: 'side', a: STAND, b: up(STAND, 10, ['toe']), hi: ['shin', 'foot'] },
  press: { view: 'side', seat: true, a: { ...SEAT, el: [76, 96], ha: [104, 84] }, b: { el: [118, 78], ha: [148, 76] }, hi: ['uarm', 'farm'] },
  incline: {
    view: 'side', bench: [[96, 168, 50, 112], [84, 168, 122, 168], [88, 168, 88, 192], [118, 168, 118, 192]],
    a: { head: [45, 87], sh: [60, 106], el: [46, 126], ha: [54, 98], hip: [100, 158], kn: [136, 154], an: [140, 190], toe: [152, 192] },
    b: { el: [64, 76], ha: [66, 46] }, hi: ['uarm', 'farm'], w: 'db',
  },
  bench: {
    view: 'side', bench: [[48, 160, 140, 160], [56, 160, 56, 192], [132, 160, 132, 192]],
    a: { head: [140, 144], sh: [122, 150], el: [108, 166], ha: [124, 140], hip: [62, 150], kn: [30, 152], an: [34, 190], toe: [46, 192] },
    b: { el: [122, 120], ha: [124, 92] }, hi: ['uarm', 'farm'], w: 'bar',
  },
  ohpress: { view: 'side', seat: true, a: { ...SEAT, el: [100, 96], ha: [100, 66] }, b: { el: [96, 46], ha: [96, 16] }, hi: ['uarm', 'farm'], w: 'db' },
  pulldown: { view: 'side', seat: true, a: { ...SEAT, el: [98, 46], ha: [104, 16] }, b: { el: [80, 100], ha: [98, 80] }, hi: ['uarm', 'farm'] },
  row: { view: 'side', seat: true, a: { ...SEAT, el: [116, 80], ha: [146, 82] }, b: { el: [68, 90], ha: [98, 86] }, hi: ['uarm', 'farm'] },
  curl: { view: 'side', a: STAND, b: { ha: [108, 56] }, hi: ['farm'], w: 'db' },
  pushdown: { view: 'side', a: { ...STAND, el: [102, 82], ha: [124, 68] }, b: { ha: [106, 110] }, hi: ['farm'] },
  ohext: { view: 'side', a: { ...STAND, el: [104, 24], ha: [84, 40] }, b: { ha: [108, -4] }, hi: ['farm'], w: 'db' },
  crunch: { view: 'side', a: { head: [106, 58], sh: [104, 82], el: [118, 74], ha: [110, 60], hip: [100, 140], kn: [100, 186], an: [66, 188], toe: [58, 190] }, b: { head: [152, 128], sh: [136, 116], el: [148, 136], ha: [142, 122] }, hi: ['torso'] },
  plank: { view: 'side', a: { head: [164, 126], sh: [148, 134], el: [148, 162], ha: [168, 162], hip: [98, 140], kn: [62, 146], an: [28, 152], toe: [22, 162] }, b: { hip: [98, 133] }, hi: ['torso'] },
  raise: { view: 'front', a: FRONT, b: { el: [60, 54], ha: [34, 56], el2: [140, 54], ha2: [166, 56] }, hi: ['uarm', 'farm'], w: 'db' },
  fly: { view: 'front', a: { ...FRONT, el: [62, 58], ha: [38, 64], el2: [138, 58], ha2: [162, 64] }, b: { el: [80, 66], ha: [96, 70], el2: [120, 66], ha2: [104, 70] }, hi: ['uarm', 'farm'] },
  shrug: { view: 'front', a: FRONT, b: { sh: [86, 44], sh2: [114, 44], el: [84, 72], ha: [84, 98], el2: [116, 72], ha2: [116, 98] }, hi: ['shoulders'], w: 'db' },
  hipab: { view: 'front', a: { ...FRONT, kn: [94, 150], an: [95, 188], kn2: [106, 150], an2: [105, 188] }, b: { kn: [82, 148], an: [68, 182], kn2: [118, 148], an2: [132, 182] }, hi: ['thigh', 'shin'] },
};

/** Exercise name → movement. First match wins; null = no demo. */
const MATCH: [RegExp, string][] = [
  [/leg press/, 'legpress'], [/leg curl|hamstring curl/, 'legcurl'], [/leg extension/, 'legext'], [/calf|tibialis|toe raise/, 'calf'],
  [/abduction|adduction|copenhagen/, 'hipab'], [/deadlift|good morning|hip thrust|glute bridge|back extension|hyperextension/, 'hinge'],
  [/squat|lunge|split|step/, 'squat'], [/lateral raise|front raise|upright/, 'raise'], [/fly|pec deck|crossover/, 'fly'], [/shrug/, 'shrug'],
  [/pulldown|pull-up|pull up|chin/, 'pulldown'], [/row|face pull|reverse fly/, 'row'], [/shoulder press|overhead press|military|arnold/, 'ohpress'],
  [/incline.*press|incline bench/, 'incline'], [/bench press|floor press|dumbbell press|chest press dumbbell/, 'bench'], [/overhead tricep|skull|french/, 'ohext'], [/pushdown|kickback|dip/, 'pushdown'], [/curl/, 'curl'],
  [/crunch|sit-up|situp|leg raise|knee raise/, 'crunch'], [/plank|hold|dead hang/, 'plank'], [/press|push-up|push up|bench/, 'press'],
];
export const movementFor = (name: string) => MATCH.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? null;

const SIDE: [Part, J, J][] = [['torso', 'sh', 'hip'], ['thigh', 'hip', 'kn'], ['shin', 'kn', 'an'], ['foot', 'an', 'toe'], ['uarm', 'sh', 'el'], ['farm', 'el', 'ha']];
const FRONT_SEGS: [Part, J, J][] = [
  ['torso', 'ne', 'pe'], ['shoulders', 'sh', 'sh2'], ['pelvis', 'hip', 'hip2'], ['thigh', 'hip', 'kn'], ['shin', 'kn', 'an'], ['thigh', 'hip2', 'kn2'], ['shin', 'kn2', 'an2'],
  ['uarm', 'sh', 'el'], ['farm', 'el', 'ha'], ['uarm', 'sh2', 'el2'], ['farm', 'el2', 'ha2'],
];

function Seg({ A, B, j1, j2, p, color }: { A: Pose; B: Pose; j1: J; j2: J; p: SharedValue<number>; color: string }) {
  const a1 = A[j1]!, b1 = B[j1]!, a2 = A[j2]!, b2 = B[j2]!;
  const props = useAnimatedProps(() => ({
    x1: a1[0] + (b1[0] - a1[0]) * p.value, y1: a1[1] + (b1[1] - a1[1]) * p.value,
    x2: a2[0] + (b2[0] - a2[0]) * p.value, y2: a2[1] + (b2[1] - a2[1]) * p.value,
  }));
  return <ALine animatedProps={props} stroke={color} strokeWidth={9} strokeLinecap="round" />;
}
function Dot({ A, B, j, p, r, color }: { A: Pose; B: Pose; j: J; p: SharedValue<number>; r: number; color: string }) {
  const a = A[j]!, b = B[j]!;
  const props = useAnimatedProps(() => ({ cx: a[0] + (b[0] - a[0]) * p.value, cy: a[1] + (b[1] - a[1]) * p.value }));
  return <ACircle animatedProps={props} r={r} fill={color} />;
}

/** Looping figure doing the movement; the parts that move are drawn in the target colour. */
function Figure({ name, p, size, color }: { name: string; p: SharedValue<number>; size: number; color: string }) {
  const c = useColors();
  const key = movementFor(name);
  if (!key) return null;
  const pat = PATTERNS[key];
  const A = pat.a, B = { ...pat.a, ...pat.b };
  const segs = pat.view === 'side' ? SIDE : FRONT_SEGS;
  const seat = (x1: number, y1: number, x2: number, y2: number) => <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.line} strokeWidth={6} strokeLinecap="round" />;
  return (
    <Svg key={key} width={size} height={size * 1.06} viewBox="0 -12 200 212">
      {!pat.seat && <Line x1={10} y1={194} x2={190} y2={194} stroke={c.line} strokeWidth={3} strokeLinecap="round" />}
      {pat.bench?.map(([x1, y1, x2, y2], i) => <Line key={`b${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.line} strokeWidth={6} strokeLinecap="round" />)}
      {pat.seat && (key === 'legpress' ? <>{seat(44, 96, 82, 160)}{seat(82, 160, 116, 160)}</> : <>{seat(78, 58, 80, 142)}{seat(80, 142, 136, 142)}</>)}
      <Dot A={A} B={B} j="head" p={p} r={13} color={c.muted} />
      {segs.map(([part, j1, j2], i) => <Seg key={i} A={A} B={B} j1={j1} j2={j2} p={p} color={pat.hi.includes(part) ? color : c.muted} />)}
      {pat.w && <Dot A={A} B={B} j="ha" p={p} r={/dumbbell/i.test(name) ? 6 : pat.w === 'bar' ? 8 : 6} color={c.text} />}
      {pat.w && pat.view === 'front' && <Dot A={A} B={B} j="ha2" p={p} r={6} color={c.text} />}
    </Svg>
  );
}

/**
 * The movement on a loop, plus the body diagram with the target muscles pulsing in time with each rep
 * (strongest at the squeeze). Red = main muscles, orange = helpers.
 */
/**
 * Start/end photos from free-exercise-db, cross-faded like a GIF (~1 s each). Paused when the screen isn't focused.
 * Calls onFail when the photos can't load (offline, missing), so the caller falls back to the stick figure.
 */
function DemoPhotos({ uris, onFail }: { uris: readonly [string, string]; onFail: () => void }) {
  const c = useColors();
  const focused = useIsFocused();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!focused) { cancelAnimation(t); return; }
    const fade = { duration: 350, easing: Easing.inOut(Easing.quad) };
    t.value = withRepeat(withSequence(withDelay(800, withTiming(1, fade)), withDelay(800, withTiming(0, fade))), -1);
    return () => cancelAnimation(t);
  }, [focused, t]);
  const top = useAnimatedStyle(() => ({ opacity: t.value }));
  const img = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: c.line }}>
      <Image source={uris[0]} style={img} contentFit="contain" cachePolicy="disk" onError={onFail} transition={150} />
      <Animated.View style={[img, top]}>
        <Image source={uris[1]} style={img} contentFit="contain" cachePolicy="disk" onError={onFail} />
      </Animated.View>
    </View>
  );
}

export function ExerciseMotion({ id, name, primary, secondary }: { id?: string; name: string; primary: string; secondary: string }) {
  const c = useColors();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.cubic) }), -1, true);
  }, [p]);
  const pulse = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * p.value }));
  const pr = toGroups(primary), se = toGroups(secondary).filter((g) => !pr.includes(g));
  const base = (g: Group) => (pr.includes(g) || se.includes(g) ? `${c.danger}33` : c.line);
  const hot = (g: Group) => (pr.includes(g) ? c.danger : se.includes(g) ? c.carbs : 'transparent');
  const map = (side: 'front' | 'back') => (
    <View>
      <BodyMap side={side} fill={base} height={170} />
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, pulse]} pointerEvents="none">
        <BodyMap side={side} fill={hot} height={170} />
      </Animated.View>
    </View>
  );
  const uris = id ? demoImages(id) : null;
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {uris && !failed
        ? <DemoPhotos uris={uris} onFail={() => setFailed(true)} />
        : movementFor(name) && <Figure name={name} p={p} size={210} color={c.danger} />}
      {pr.length > 0 && <Row gap={24}>{map('front')}{map('back')}</Row>}
      <Row gap={14}>
        <Row gap={4}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.danger }} /><T v="small">Main muscles</T></Row>
        {se.length > 0 && <Row gap={4}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.carbs }} /><T v="small">Helpers</T></Row>}
      </Row>
    </View>
  );
}
