import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { addCustomExercise, listExercises, type Exercise } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { Btn, Input, Item, Row, Segmented, T } from './ui';

export const CATEGORIES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Full body'];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Cable', 'Machine', 'Bodyweight', 'Resistance bands'];

function Chips({ items, value, onChange }: { items: string[]; value: string; onChange: (v: string) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {items.map((x) => (
        <Btn key={x} small title={x} kind={value === x ? 'primary' : 'secondary'} onPress={() => onChange(value === x ? '' : x)}
          style={{ backgroundColor: value === x ? c.accent : c.surface }} />
      ))}
    </ScrollView>
  );
}

export function ExercisePicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const c = useColors();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [list, setList] = useState<Exercise[]>([]);
  const [mode, setMode] = useState<'pick' | 'new'>('pick');
  const [nName, setNName] = useState(''); const [nCat, setNCat] = useState('Chest'); const [nEq, setNEq] = useState('Barbell');

  useEffect(() => { if (visible) listExercises(q, cat).then(setList); }, [q, cat, visible]);

  async function create() {
    if (!nName.trim()) return;
    const id = await addCustomExercise({ name: nName.trim(), category: nCat, equipment: nEq });
    onPick({ id, name: nName.trim(), category: nCat, equipment: nEq, primary_muscles: '', secondary_muscles: '', instructions: '', is_custom: 1 });
    setNName(''); setMode('pick');
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h2">{mode === 'pick' ? 'Add exercise' : 'Custom exercise'}</T>
          <Btn small kind="ghost" icon="close" title="Close" onPress={onClose} />
        </Row>
        <Segmented value={mode} onChange={setMode} options={[{ key: 'pick', label: 'Library' }, { key: 'new', label: 'Create custom' }]} />
        {mode === 'pick' ? (
          <>
            <Input placeholder="Search exercises" value={q} onChangeText={setQ} autoFocus />
            <View><Chips items={CATEGORIES} value={cat} onChange={setCat} /></View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {list.map((e) => (
                <Item key={e.id} icon="barbell-outline" title={e.name} sub={`${e.category} · ${e.equipment}${e.is_custom ? ' · custom' : ''}`}
                  onPress={() => onPick(e)} right={<T color={c.accent}>Add</T>} />
              ))}
              {!list.length && <T v="muted">No match. Create a custom exercise instead.</T>}
            </ScrollView>
          </>
        ) : (
          <View style={{ gap: 12 }}>
            <Input label="Name" value={nName} onChangeText={setNName} placeholder="e.g. Landmine Press" />
            <T v="small">CATEGORY</T><View><Chips items={CATEGORIES} value={nCat} onChange={(v) => setNCat(v || nCat)} /></View>
            <T v="small">EQUIPMENT</T><View><Chips items={EQUIPMENT} value={nEq} onChange={(v) => setNEq(v || nEq)} /></View>
            <Btn title="Create and add" icon="add" onPress={create} disabled={!nName.trim()} />
          </View>
        )}
      </View>
    </Modal>
  );
}
