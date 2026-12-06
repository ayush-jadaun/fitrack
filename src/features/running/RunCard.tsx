import type { ComponentRef, Ref } from 'react';
import { Image, Text, View, type TextStyle } from 'react-native';
import type { Run } from '@/database/repositories/runs';
import type { Units } from '@/hooks/useSettings';
import { RouteTrace } from '@/components/RouteTrace';
import { fmtDuration, fmtPace } from '@/utils/units';

export type Template = 'classic' | 'dark' | 'minimal' | 'story';
export type MapLook = 'trace' | 'grid' | 'map';
export type CardStat = 'distance' | 'duration' | 'pace' | 'calories' | 'elevation' | 'date';
export type CardOptions = {
  template: Template; bg: string; accent: string; stats: Record<CardStat, boolean>;
  showRoute: boolean; caption: string; mapLook: MapLook; distance: Units['distance'];
};

// Logical size; captured at 3x (1080 px wide) for sharp PNGs.
export const CARD_W = 360;
export const cardHeight = (t: Template) => (t === 'story' ? 640 : t === 'minimal' ? 360 : 450);

const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 160;
};

type Props = { run: Run; route: [number, number][]; o: CardOptions; mapUri: string | null; ref?: Ref<ComponentRef<typeof View>> };

/** The exported image: plain RN views only, no buttons or controls. */
export function RunCard({ run, route, o, mapUri, ref }: Props) {
  const fg = isLight(o.bg) ? '#0A0A0B' : '#F4F4F5';
  const muted = isLight(o.bg) ? '#5F5F68' : '#A1A1AA';
  const u = { weight: 'kg', length: 'cm', distance: o.distance } as Units;
  const distNum = ((run.distance_m ?? 0) / (o.distance === 'km' ? 1000 : 1609.344)).toFixed(2);
  const H = cardHeight(o.template);
  const stats: { k: CardStat; label: string; value: string }[] = [
    { k: 'distance' as const, label: o.distance === 'km' ? 'KILOMETRES' : 'MILES', value: distNum },
    { k: 'duration' as const, label: 'TIME', value: fmtDuration(run.duration_s) },
    { k: 'pace' as const, label: `PACE /${o.distance.toUpperCase()}`, value: fmtPace(run.avg_pace, u).split(' ')[0] },
    { k: 'calories' as const, label: 'KCAL (EST.)', value: `${Math.round(run.calories ?? 0)}` },
    { k: 'elevation' as const, label: 'ELEV GAIN', value: run.elev_gain_m != null ? `${Math.round(run.elev_gain_m)} m` : '—' },
  ].filter((s) => o.stats[s.k] && !(s.k === 'elevation' && run.elev_gain_m == null));
  const date = new Date(run.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const kind = run.mode === 'walk' || run.mode === 'indoor_walk' ? 'WALK' : 'RUN';
  const hasRoute = o.showRoute && route.length > 1;

  const map = (w: number, h: number, radius = 0) => {
    if (!hasRoute) return null;
    return (
      <View style={{ width: w, height: h, borderRadius: radius, overflow: 'hidden' }}>
        {o.mapLook === 'map' && mapUri && <Image source={{ uri: mapUri }} style={{ position: 'absolute', width: w, height: h }} />}
        <RouteTrace route={route} width={w} height={h} color={o.accent} grid={o.mapLook === 'grid'} gridColor={isLight(o.bg) ? '#00000010' : '#ffffff14'} pad={o.template === 'minimal' ? 10 : 24} />
      </View>
    );
  };
  const brand = (color = muted) => <Text style={{ color, fontSize: 11, fontWeight: '800', letterSpacing: 2 }}>FITOS</Text>;
  const caption = o.caption ? <Text style={{ color: fg, fontSize: 15, fontWeight: '600' }} numberOfLines={2}>{o.caption}</Text> : null;
  const statBlock = (s: (typeof stats)[number], big = false, style?: TextStyle) => (
    <View key={s.k} style={{ minWidth: 80 }}>
      <Text style={{ color: muted, fontSize: 10, fontWeight: '700', letterSpacing: 1 }}>{s.label}</Text>
      <Text style={[{ color: fg, fontSize: big ? 30 : 22, fontWeight: '800', fontVariant: ['tabular-nums'] }, style]}>{s.value}</Text>
    </View>
  );

  let body;
  if (o.template === 'classic') {
    body = (<>
      {map(CARD_W, 250)}
      <View style={{ padding: 18, gap: 12, flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: o.accent, fontWeight: '800', fontSize: 13, letterSpacing: 2 }}>{kind}</Text>
          {o.stats.date && <Text style={{ color: muted, fontSize: 12 }}>{date}</Text>}
        </View>
        {caption}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>{stats.map((s) => statBlock(s))}</View>
        <View style={{ flex: 1 }} />
        {brand()}
      </View>
    </>);
  } else if (o.template === 'dark') {
    const d = stats.find((s) => s.k === 'distance');
    body = (
      <View style={{ flex: 1, padding: 22, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: o.accent, fontWeight: '900', fontSize: 14, letterSpacing: 3 }}>{kind}</Text>
          {o.stats.date && <Text style={{ color: muted, fontSize: 12 }}>{date}</Text>}
        </View>
        {hasRoute && <View style={{ alignItems: 'center' }}>{map(CARD_W - 44, 170)}</View>}
        <View style={{ gap: 6 }}>
          {d && <Text style={{ color: fg, fontSize: 76, fontWeight: '900', letterSpacing: -2, lineHeight: 80 }}>{d.value}<Text style={{ fontSize: 22, color: o.accent }}> {o.distance}</Text></Text>}
          {caption}
          <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>{stats.filter((s) => s.k !== 'distance').map((s) => statBlock(s))}</View>
        </View>
        {brand(o.accent)}
      </View>
    );
  } else if (o.template === 'minimal') {
    body = (
      <View style={{ flex: 1, padding: 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ gap: 4, flex: 1 }}>
            {o.stats.date && <Text style={{ color: muted, fontSize: 12 }}>{date}</Text>}
            {caption}
          </View>
          {hasRoute && map(110, 110, 12)}
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{stats.map((s) => statBlock(s, s.k === 'distance'))}</View>
        <View style={{ height: 1, backgroundColor: muted, opacity: 0.3 }} />
        {brand()}
      </View>
    );
  } else {
    body = (
      <View style={{ flex: 1, paddingVertical: 36, paddingHorizontal: 24, justifyContent: 'space-between' }}>
        <View style={{ gap: 6 }}>
          <Text style={{ color: o.accent, fontWeight: '900', fontSize: 14, letterSpacing: 3 }}>{kind}</Text>
          {o.stats.date && <Text style={{ color: muted, fontSize: 13 }}>{date}</Text>}
          {caption}
        </View>
        {hasRoute && <View style={{ alignItems: 'center' }}>{map(CARD_W - 48, 300)}</View>}
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>{stats.map((s) => statBlock(s, s.k === 'distance'))}</View>
          {brand(o.accent)}
        </View>
      </View>
    );
  }

  return (
    <View ref={ref} collapsable={false} style={{ width: CARD_W, height: H, backgroundColor: o.bg, overflow: 'hidden' }}>
      {body}
    </View>
  );
}
