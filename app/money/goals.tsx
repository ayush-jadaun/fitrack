import { useState } from 'react';
import { Stack } from 'expo-router';
import { contribute, deleteGoal, listGoals, saveGoal } from '@/database/repositories/money';
import { addDays, fmtINR, toPaise } from '@/features/money/money';
import { dayKey } from '@/database/db';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { celebrate, haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { Dimensions, View } from 'react-native';

// months undefined = keep the saved deadline (editing a goal must not wipe it)
type Edit = { id?: string; name: string; target: string; months?: number | null; deadline?: string | null };
const SPANS = [null, 3, 6, 12, 24];

/** Savings goals: target, optional deadline, contributions and the monthly amount needed. */
export default function Goals() {
  const c = useColors();
  const { data, reload } = useQuery(() => listGoals());
  const [edit, setEdit] = useState<Edit | null>(null);
  if (!data) return <Loading />;

  async function save() {
    if (!edit) return;
    const target = toPaise(edit.target);
    if (!edit.name.trim() || !target) { haptic.error(); return Alert.alert('Name and target', 'e.g. Laptop, ₹80,000.'); }
    await saveGoal({ id: edit.id, name: edit.name.trim(), target_paise: target, deadline: edit.months === undefined ? edit.deadline ?? null : edit.months ? addDays(dayKey(), Math.round(edit.months * 30.4)) : null });
    haptic.success();
    setEdit(null); reload();
  }
  const remove = async (id: string, name: string) => {
    haptic.heavy();
    const undo = await deleteGoal(id);
    setEdit(null); reload();
    toast(`Deleted ${name}`, async () => { await undo(); reload(); });
  };
  const saved = data.reduce((a, g) => a + g.saved, 0), target = data.reduce((a, g) => a + g.target_paise, 0);

  return (
    <Screen footer={<Btn title="New goal" icon="flag-outline" onPress={() => setEdit({ name: '', target: '', months: 6 })} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: 'Savings goals' }} />
      {data.length === 0 ? <T v="muted">Saving for a laptop, a trip, an emergency fund? Add a goal and log what you put aside.</T> : (
        <View style={{ gap: 2 }}>
          <T v="small">SAVED SO FAR</T>
          <T v="big">{fmtINR(saved)}</T>
          <T v="small">{`of ${fmtINR(target)} across ${data.length} goal${data.length === 1 ? '' : 's'}`}</T>
        </View>
      )}
      {data.map((g) => (
        <Card key={g.id} style={{ gap: 8 }} onPress={() => setEdit({ id: g.id, name: g.name, target: String(g.target_paise / 100), deadline: g.deadline })}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3">{g.name}</T>
            <T v="small">{`${Math.round(g.pct * 100)}%`}</T>
          </Row>
          <Bar value={g.saved} max={g.target_paise} color={g.pct >= 1 ? c.good : c.accent} />
          <T v="small">{`${fmtINR(g.saved)} of ${fmtINR(g.target_paise)}${g.perMonth ? ` · save ${fmtINR(g.perMonth)}/month` : ''}${g.overdue ? ' · deadline passed' : ''}`}</T>
          <Btn small kind="secondary" title="Add money" icon="add" onPress={() => Alert.prompt(`Add to ${g.name}`, 'Amount in ₹', async (v) => {
            const p = toPaise(v);
            if (!p) return;
            await contribute(g.id, p);
            if (g.saved + p >= g.target_paise) celebrate(); else haptic.success();
            reload();
          })} />
        </Card>
      ))}

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit goal' : 'New goal'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
        {edit && (
          <Card style={{ gap: 12 }}>
            <Input label="Name" value={edit.name} onChangeText={(name) => setEdit({ ...edit, name })} placeholder="e.g. Laptop" />
            <Input label="Target (₹)" value={edit.target} onChangeText={(target) => setEdit({ ...edit, target })} keyboardType="decimal-pad" />
            <T v="small">{edit.months === undefined && edit.deadline ? `BY WHEN · now ${new Date(`${edit.deadline}T00:00:00`).toLocaleDateString([], { month: 'short', year: 'numeric' })}` : 'BY WHEN'}</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{SPANS.map((m) => <Tag key={String(m)} label={m ? `${m} months` : 'No deadline'} selected={edit.months === m || (edit.months === undefined && m === null && !edit.deadline)} onPress={() => setEdit({ ...edit, months: m })} />)}</Row>
            <Btn title="Save" icon="checkmark" onPress={save} />
            {edit.id && <Btn kind="ghost" title="Delete goal" icon="trash-outline" onPress={() => remove(edit.id!, edit.name)} />}
          </Card>
        )}
      </Sheet>
    </Screen>
  );
}
