import { Pressable, Text, View } from 'react-native';
import { useSettings } from '@/hooks/useSettings';
import { ACCENTS, paletteFor, useColors, type AccentKey } from '@/components/theme';
import { Group, Row, Screen, Segmented, T } from '@/components/ui';
import { Switch } from '@/components/nm/switch';
import { haptic } from '@/components/motion';
import { applyAppIcon } from '@/services/appIcon';

export default function AppearanceSettings() {
  const s = useSettings();
  const c = useColors();
  const { units } = s;
  return (
    <Screen>
      <Group fields title="Colour theme">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(Object.keys(ACCENTS) as AccentKey[]).map((k) => {
            const t = ACCENTS[k], p = paletteFor(k, 'dark'), on = s.accent === k;
            return (
              <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${t.name} ${t.label}`} onPress={() => {
                haptic.select();
                s.update({ accent: k });
                if (s.iconFollowsTheme) applyAppIcon(k).catch(() => {});
              }} style={{
                width: '30.5%', alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 16, backgroundColor: p.bg,
                borderWidth: on ? 2 : 1, borderColor: on ? p.accent : c.line,
              }}>
                <Text style={{ fontSize: 30, fontWeight: '800', color: p.accent }}>改</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#F4F4F5' }}>{`${t.name} ${t.kanji}`}</Text>
                <Text style={{ fontSize: 10, color: '#9A9AA2' }}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T>App icon follows the theme</T>
            <T v="small">Home-screen icon changes colour too</T>
          </View>
          <Switch value={s.iconFollowsTheme} onValueChange={(v: boolean) => { s.update({ iconFollowsTheme: v }); applyAppIcon(v ? s.accent : 'kin').catch(() => {}); }} />
        </Row>
      </Group>
      <Group fields title="Mode">
        <Segmented value={s.theme} onChange={(theme) => s.update({ theme })} options={[{ key: 'dark', label: 'Dark' }, { key: 'light', label: 'Light' }, { key: 'system', label: 'System' }]} />
      </Group>
      <Group fields title="Units">
        <T v="small">WEIGHT</T>
        <Segmented value={units.weight} onChange={(weight) => s.update({ units: { ...units, weight } })} options={[{ key: 'kg', label: 'kg' }, { key: 'lb', label: 'lb' }]} />
        <T v="small">DISTANCE</T>
        <Segmented value={units.distance} onChange={(distance) => s.update({ units: { ...units, distance } })} options={[{ key: 'km', label: 'km' }, { key: 'mi', label: 'miles' }]} />
        <T v="small">BODY MEASUREMENTS</T>
        <Segmented value={units.length} onChange={(length) => s.update({ units: { ...units, length } })} options={[{ key: 'cm', label: 'cm' }, { key: 'in', label: 'inches' }]} />
      </Group>
    </Screen>
  );
}
