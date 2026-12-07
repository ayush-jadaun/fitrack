import { useEffect, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addCustomExercise, listExercises, type Exercise } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { T } from './ui';
import { Sheet } from './nm/sheet';
import { Tabs } from './nm/tabs';
import { Input } from './nm/input';
import { Tag } from './nm/tag';
import { Select } from './nm/select';
import { Button } from './nm/button';
import { EmptyState } from './nm/empty-state';

export const CATEGORIES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Full body'];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Resistance bands'];
const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  Barbell: 'barbell', Dumbbell: 'barbell-outline', Cable: 'git-pull-request-outline', Machine: 'cog-outline',
  Bodyweight: 'body-outline', 'Resistance bands': 'pulse-outline',
};

/** Bottom sheet to pick an exercise from the library or create a custom one. */
export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const c = useColors();
  const [tab, setTab] = useState('library');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [list, setList] = useState<Exercise[]>([]);
  const [nName, setNName] = useState('');
  const [nCat, setNCat] = useState('Chest');
  const [nEq, setNEq] = useState('Barbell');

  useEffect(() => { if (visible) listExercises(q, cat).then(setList); }, [q, cat, visible]);

  async function create() {
    if (!nName.trim()) return;
    const id = await addCustomExercise({ name: nName.trim(), category: nCat, equipment: nEq });
    onPick({ id, name: nName.trim(), category: nCat, equipment: nEq, primary_muscles: '', secondary_muscles: '', instructions: '', is_custom: 1 });
    setNName(''); setTab('library');
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Add exercise" height={Math.round(Dimensions.get('window').height * 0.88)}>
      <View style={{ flex: 1, gap: 12 }}>
        <Tabs variant="pill" activeKey={tab} onChange={setTab}
          items={[{ key: 'library', label: 'Library' }, { key: 'create', label: 'Create custom' }]} />

        {tab === 'library' ? (
          <>
            <Input value={q} onChangeText={setQ} placeholder="Search exercises" clearable onClear={() => setQ('')}
              prefix={<Ionicons name="search" size={18} color={c.muted} />} />
            <View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                <Tag label="All" selected={cat === ''} onPress={() => setCat('')} />
                {CATEGORIES.map((x) => <Tag key={x} label={x} selected={cat === x} onPress={() => setCat(cat === x ? '' : x)} />)}
              </ScrollView>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
              {list.map((e) => (
                <Pressable key={e.id} onPress={() => onPick(e)} style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1,
                  borderBottomWidth: 1, borderColor: c.border,
                })}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: `${c.accent}1F`, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={ICON[e.equipment] ?? 'barbell-outline'} size={20} color={c.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T>{e.name}</T>
                    <T v="small">{e.category} · {e.equipment}{e.is_custom ? ' · custom' : ''}</T>
                  </View>
                  <Ionicons name="add-circle" size={26} color={c.accent} />
                </Pressable>
              ))}
              {!list.length && (
                <EmptyState variant="compact" icon={<Ionicons name="search-outline" size={28} color={c.muted} />}
                  title="No match" description="Create it as a custom exercise."
                  action={{ label: 'Create custom', onPress: () => { setNName(q); setTab('create'); } }} />
              )}
            </ScrollView>
          </>
        ) : (
          <View style={{ gap: 12 }}>
            <Input label="Exercise name" value={nName} onChangeText={setNName} placeholder="e.g. Landmine press" required />
            <Select label="Muscle group" value={nCat} onChange={setNCat} options={CATEGORIES.map((x) => ({ label: x, value: x }))} />
            <Select label="Equipment" value={nEq} onChange={setNEq} options={EQUIPMENT.map((x) => ({ label: x, value: x }))} />
            <Button fullWidth size="lg" disabled={!nName.trim()} onPress={create}
              iconLeft={<Ionicons name="add" size={20} color={c.accentText} />}>Create and add</Button>
          </View>
        )}
      </View>
    </Sheet>
  );
}
