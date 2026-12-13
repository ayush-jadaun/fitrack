import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getHabit, saveHabit } from '@/database/repositories/habits';
import type { HabitKind } from '@/features/habits/logic';
import { rescheduleNotifications } from '@/services/notifications';
import { Alert } from '@/components/Dialog';
import { TimePill } from '@/components/fields';
import { useColors } from '@/components/theme';
import { CardSection, Row, Screen, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { Button } from '@/components/nm/button';
import { Input } from '@/components/nm/input';
import { Switch } from '@/components/nm/switch';
import { Tag } from '@/components/nm/tag';
import { HABIT_COLORS, HABIT_ICONS, HabitIcon } from '@/components/habits/HabitRow';

const KINDS: { k: HabitKind; label: string; hint: string }[] = [
  { k: 'yesno', label: 'Daily tick', hint: 'Done or not, e.g. Meditate, Read.' },
  { k: 'count', label: 'Counted', hint: 'Reach a number each day, e.g. 8 glasses of water.' },
  { k: 'quit', label: 'Quit / avoid', hint: 'Count clean days; log a slip when it happens, e.g. No junk food.' },
  { k: 'weekly', label: 'X times a week', hint: 'Any days, e.g. Run 3× a week.' },
];
const WEEKDAYS = [['1', 'M'], ['2', 'T'], ['3', 'W'], ['4', 'T'], ['5', 'F'], ['6', 'S'], ['0', 'S']] as const;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Create or edit a habit: type, target, schedule, icon, colour, reminder. */
export default function EditHabit() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HabitKind>('yesno');
  const [target, setTarget] = useState('8');
  const [weekly, setWeekly] = useState(3);
  const [unit, setUnit] = useState('');
  const [days, setDays] = useState('0123456');
  const [icon, setIcon] = useState<string>(HABIT_ICONS[0]);
  const [color, setColor] = useState(HABIT_COLORS[0]);
  const [remind, setRemind] = useState(false);
  const [time, setTime] = useState('20:00');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getHabit(id).then((h) => {
      if (!h) return;
      setName(h.name); setKind(h.kind); setDays(h.days); setIcon(h.icon); setColor(h.color); setUnit(h.unit ?? '');
      if (h.kind === 'count') setTarget(`${h.target}`);
      if (h.kind === 'weekly') setWeekly(h.target);
      setRemind(!!h.reminder); if (h.reminder) setTime(h.reminder);
    });
  }, [id]);

  const toggleDay = (d: string) => {
    const next = days.includes(d) ? days.replace(d, '') : [...days, d].sort().join('');
    if (next) { haptic.select(); setDays(next); }
  };

  async function save() {
    if (!name.trim()) { haptic.error(); return Alert.alert('Name it', 'e.g. Drink water, Read, No junk food.'); }
    const n = kind === 'count' ? Math.round(Number(target)) : kind === 'weekly' ? weekly : 1;
    if (!Number.isFinite(n) || n < 1) { haptic.error(); return Alert.alert('Daily target', 'Enter a number of 1 or more.'); }
    setBusy(true);
    const saved = await saveHabit({
      id, name: name.trim(), kind, icon, color, target: n, unit: kind === 'count' && unit.trim() ? unit.trim() : null,
      days: kind === 'yesno' || kind === 'count' ? days : '0123456', reminder: remind ? time : null,
    });
    await rescheduleNotifications();
    haptic.success();
    if (id) router.back(); else router.replace({ pathname: '/habits/[id]', params: { id: saved } });
  }

  return (
    <Screen footer={
      <Button size="lg" fullWidth style={{ flex: 1 }} loading={busy} onPress={save} iconLeft={<Ionicons name="checkmark" size={20} color={c.accentText} />}>
        {id ? 'Save' : 'Create habit'}
      </Button>
    }>
      <Stack.Screen options={{ title: id ? 'Edit habit' : 'New habit' }} />
      <Row gap={12}>
        <HabitIcon icon={icon} color={color} size={48} />
        <View style={{ flex: 1 }}>
          <Input value={name} onChangeText={setName} placeholder="Habit name" autoFocus={!id} maxLength={40} />
        </View>
      </Row>

      <CardSection title="Type" icon="options-outline">
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {KINDS.map((x) => <Tag key={x.k} label={x.label} selected={kind === x.k} onPress={() => setKind(x.k)} />)}
        </Row>
        <T v="small">{KINDS.find((x) => x.k === kind)!.hint}</T>
        {kind === 'count' && (
          <Row gap={10}>
            <View style={{ width: 110 }}><Input value={target} onChangeText={setTarget} keyboardType="number-pad" label="Per day" selectTextOnFocus /></View>
            <View style={{ flex: 1 }}><Input value={unit} onChangeText={setUnit} label="Unit (optional)" placeholder="glasses" maxLength={16} /></View>
          </Row>
        )}
        {kind === 'weekly' && (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5, 6].map((n) => <Tag key={n} label={`${n}×`} selected={weekly === n} onPress={() => setWeekly(n)} />)}
          </Row>
        )}
        {(kind === 'yesno' || kind === 'count') && (
          <View style={{ gap: 6 }}>
            <T v="small">On these days</T>
            <Row gap={6}>
              {WEEKDAYS.map(([d, l]) => {
                const on = days.includes(d);
                return (
                  <Pressable key={d} onPress={() => toggleDay(d)} accessibilityLabel={DAY_NAMES[Number(d)]} accessibilityState={{ selected: on }} style={{ flex: 1, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: on ? `${c.accent}26` : 'transparent', borderWidth: 1.5, borderColor: on ? c.accent : c.line }}>
                    <T v="small" color={on ? c.accent : c.muted} style={{ fontWeight: '700' }}>{l}</T>
                  </Pressable>
                );
              })}
            </Row>
          </View>
        )}
      </CardSection>

      <CardSection title="Look" icon="color-palette-outline">
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {HABIT_ICONS.map((i) => (
            <Pressable key={i} onPress={() => { haptic.select(); setIcon(i); }} accessibilityLabel={i}
              style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: icon === i ? color : 'transparent' }}>
              <Ionicons name={i} size={20} color={icon === i ? color : c.muted} />
            </Pressable>
          ))}
        </Row>
        <Row gap={10}>
          {HABIT_COLORS.map((k) => (
            <Pressable key={k} onPress={() => { haptic.select(); setColor(k); }} accessibilityLabel={`Colour ${k}`}
              style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: k, borderWidth: color === k ? 3 : 0, borderColor: c.text }} />
          ))}
        </Row>
      </CardSection>

      <CardSection title="Reminder" icon="alarm-outline">
        <Switch value={remind} onValueChange={setRemind} label="Remind me" description="Skipped once it's done for the day. Needs notifications on in Settings." />
        {remind && <Row style={{ justifyContent: 'space-between' }}><T>Time</T><TimePill value={time} onCommit={setTime} /></Row>}
      </CardSection>

    </Screen>
  );
}
