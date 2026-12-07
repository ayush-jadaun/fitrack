import { useSettings } from '@/hooks/useSettings';
import { Card, Screen, Segmented, T } from '@/components/ui';

export default function AppearanceSettings() {
  const s = useSettings();
  const { units } = s;
  return (
    <Screen>
      <Card>
        <T v="small">THEME</T>
        <Segmented value={s.theme} onChange={(theme) => s.update({ theme })} options={[{ key: 'dark', label: 'Dark' }, { key: 'light', label: 'Light' }, { key: 'system', label: 'System' }]} />
      </Card>
      <Card>
        <T v="small">WEIGHT</T>
        <Segmented value={units.weight} onChange={(weight) => s.update({ units: { ...units, weight } })} options={[{ key: 'kg', label: 'kg' }, { key: 'lb', label: 'lb' }]} />
        <T v="small">DISTANCE</T>
        <Segmented value={units.distance} onChange={(distance) => s.update({ units: { ...units, distance } })} options={[{ key: 'km', label: 'km' }, { key: 'mi', label: 'miles' }]} />
        <T v="small">BODY MEASUREMENTS</T>
        <Segmented value={units.length} onChange={(length) => s.update({ units: { ...units, length } })} options={[{ key: 'cm', label: 'cm' }, { key: 'in', label: 'inches' }]} />
      </Card>
    </Screen>
  );
}
