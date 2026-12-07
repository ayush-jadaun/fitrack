import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { Switch } from '@/components/nm/switch';
import { useLocalSearchParams } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { getRun, type Run } from '@/database/repositories/runs';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Input, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { RunCard, CARD_W, cardHeight, type CardOptions, type CardStat } from '@/features/running/RunCard';

const BGS = ['#0A0A0B', '#141416', '#1B2A1F', '#0F1B2D', '#FFFFFF', '#F4EFE6', '#FF5A1F', '#C6F432'];
const ACCENTS = ['#C6F432', '#FF5A1F', '#4FC3F7', '#F06292', '#FFFFFF', '#0A0A0B'];
const TEMPLATE_BG = { classic: '#141416', dark: '#0A0A0B', minimal: '#FFFFFF', story: '#0F1B2D' } as const;

export default function CardScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const [run, setRun] = useState<Run | null>(null);
  const [mapUri, setMapUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [o, setO] = useState<CardOptions>({
    template: 'classic', bg: TEMPLATE_BG.classic, accent: '#C6F432', showRoute: true, caption: '', mapLook: 'trace', distance: units.distance,
    stats: { distance: true, duration: true, pace: true, calories: true, elevation: false, date: true },
  });
  const set = (p: Partial<CardOptions>) => setO({ ...o, ...p });

  useEffect(() => { getRun(id).then(setRun); }, [id]);
  const route: [number, number][] = run?.route ? JSON.parse(run.route) : [];

  // Optional real map background: needs network once; trace mode stays fully offline.
  useEffect(() => {
    if (o.mapLook !== 'map' || route.length < 2 || mapUri) return;
    const lons = route.map((p) => p[0]), lats = route.map((p) => p[1]);
    const padLon = (Math.max(...lons) - Math.min(...lons)) * 0.15 + 0.001, padLat = (Math.max(...lats) - Math.min(...lats)) * 0.15 + 0.001;
    StaticMapImageManager.createImage({
      mapStyle: {
        version: 8,
        sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256 } },
        layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.6, 'raster-opacity': 0.8 } }],
      },
      bounds: [Math.min(...lons) - padLon, Math.min(...lats) - padLat, Math.max(...lons) + padLon, Math.max(...lats) + padLat],
      width: CARD_W, height: 300, output: 'file', logo: false,
    }).then(setMapUri).catch(() => { Alert.alert('Map unavailable', 'Offline or map failed to load. Using route trace instead.'); set({ mapLook: 'trace' }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.mapLook, run]);

  if (!run) return <Screen><T v="muted">Loading…</T></Screen>;

  const capture = () => captureRef(ref, { format: 'png', quality: 1, width: CARD_W * 3, height: cardHeight(o.template) * 3, result: 'tmpfile' });

  async function share() {
    setBusy(true);
    try {
      const uri = await capture();
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share run', UTI: 'public.png' });
    } catch (e) { Alert.alert('Share failed', String(e)); } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    try {
      const perm = await requestPermissionsAsync(true);
      if (!perm.granted) return Alert.alert('Permission needed', 'Allow photo access to save the card.');
      await Asset.create(await capture());
      Alert.alert('Saved', 'Card saved to your gallery.');
    } catch (e) { Alert.alert('Save failed', String(e)); } finally { setBusy(false); }
  }

  const scale = Math.min(1, 320 / CARD_W);
  return (
    <Screen>
      <View style={{ alignItems: 'center' }}>
        <View style={{ transform: [{ scale }], width: CARD_W, height: cardHeight(o.template), marginVertical: (cardHeight(o.template) * (scale - 1)) / 2, borderRadius: 4, overflow: 'hidden' }}>
          <RunCard ref={ref} run={run} route={route} o={o} mapUri={mapUri} />
        </View>
      </View>

      <Row>
        <Btn title="Share" icon="share-social" onPress={share} disabled={busy} style={{ flex: 1 }} />
        <Btn title="Save" icon="download-outline" kind="secondary" onPress={save} disabled={busy} style={{ flex: 1 }} />
      </Row>
      <T v="small">Share opens the system sheet: Instagram Stories, WhatsApp, etc. PNG is 1080 px wide.</T>

      <Section title="Template">
        <Segmented value={o.template} onChange={(template) => set({ template, bg: TEMPLATE_BG[template] })}
          options={[{ key: 'classic', label: 'Classic' }, { key: 'dark', label: 'Athletic' }, { key: 'minimal', label: 'Minimal' }, { key: 'story', label: 'Story' }]} />
      </Section>
      <Section title="Background">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {BGS.map((b) => <Swatch key={b} color={b} on={o.bg === b} onPress={() => set({ bg: b })} ring={c.accent} />)}
        </ScrollView>
      </Section>
      <Section title="Route color">
        <Row gap={8}>{ACCENTS.map((a) => <Swatch key={a} color={a} on={o.accent === a} onPress={() => set({ accent: a })} ring={c.text} />)}</Row>
      </Section>
      <Section title="Route">
        <Row style={{ justifyContent: 'space-between' }}><T>Show route</T><Switch value={o.showRoute} onValueChange={(showRoute) => set({ showRoute })} /></Row>
        {o.showRoute && <Segmented value={o.mapLook} onChange={(mapLook) => set({ mapLook })}
          options={[{ key: 'trace', label: 'Trace' }, { key: 'grid', label: 'Trace + grid' }, { key: 'map', label: 'OSM map' }]} />}
      </Section>
      <Section title="Stats">
        {(Object.keys(o.stats) as CardStat[]).map((k) => (
          <Row key={k} style={{ justifyContent: 'space-between' }}>
            <T>{k[0].toUpperCase() + k.slice(1)}{k === 'elevation' && run.elev_gain_m == null ? ' (not reliable for this run)' : ''}</T>
            <Switch value={o.stats[k]} onValueChange={(v) => set({ stats: { ...o.stats, [k]: v } })} />
          </Row>
        ))}
        <Segmented value={o.distance} onChange={(distance) => set({ distance })} options={[{ key: 'km', label: 'Kilometres' }, { key: 'mi', label: 'Miles' }]} />
      </Section>
      <Input label="Caption" value={o.caption} onChangeText={(caption) => set({ caption })} placeholder="Morning grind ☀️" maxLength={80} />
    </Screen>
  );
}

function Swatch({ color, on, onPress, ring }: { color: string; on: boolean; onPress: () => void; ring: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={`Color ${color}`}
      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color, borderWidth: on ? 3 : 1, borderColor: on ? ring : '#88888855' }} />
  );
}
