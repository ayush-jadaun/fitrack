import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Switch } from '@/components/nm/switch';
import { DAY_MS, dayKey, uuid } from '@/database/db';
import { Tag } from '@/components/nm/tag';
import { reminderCounts } from '@/database/repositories/reminders';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { DAYS, TimePill, validTime } from '@/components/fields';
import { REMINDERS, ReminderControls, ReminderSwitch, updateNotify, type ReminderKind } from '@/components/ReminderBell';
import { useColors } from '@/components/theme';
import { Btn, Card, Group, Icon, Input, Row, RowItem, Screen, Segmented, T, type IconName } from '@/components/ui';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const FITNESS: { kind: ReminderKind; icon: IconName; color?: 'protein' | 'carbs' }[] = [
  { kind: 'weighIn', icon: 'scale-outline' },
  { kind: 'water', icon: 'water-outline', color: 'protein' },
  { kind: 'lunch', icon: 'restaurant-outline', color: 'carbs' },
  { kind: 'eveningCheck', icon: 'moon-outline' },
  { kind: 'workout', icon: 'barbell-outline' },
];

/**
 * Every reminder in the app on one page. Fitness ones toggle inline (tap a row for its times); module reminders
 * (tasks, habits, bills, classes) live next to the thing itself, so here they're counts that tap through.
 * The same reminders are also reachable from the bell on each screen (ReminderBell).
 */
export default function NotificationSettings() {
  const c = useColors();
  const n = useSettings((s) => s.notify);
  const [open, setOpen] = useState<ReminderKind | null>(null);
  const [rem, setRem] = useState({ label: '', time: '08:00' });
  const { data: counts } = useQuery(reminderCounts);

  const removeCustom = (id: string, label: string) => {
    const gone = n.custom.find((x) => x.id === id)!;
    haptic.tap();
    updateNotify({ custom: n.custom.filter((x) => x.id !== id) });
    // read fresh on undo: other reminders may have changed in the meantime
    toast(`Deleted “${label}”`, async () => { await updateNotify({ custom: [...useSettings.getState().notify.custom, gone] }); });
  };

  const modules: { icon: IconName; title: string; sub: string; href: Href }[] = counts ? [
    { icon: 'checkbox-outline', title: 'Tasks', sub: counts.tasks ? `${counts.tasks} task${counts.tasks === 1 ? ' has a reminder' : 's have reminders'}` : 'Set on each task', href: '/tasks' },
    { icon: 'repeat', title: 'Habits', sub: counts.habits ? `${counts.habits} habit${counts.habits === 1 ? '' : 's'} with a reminder` : 'Set on each habit', href: '/habits' },
    { icon: 'receipt-outline', title: 'Bills', sub: counts.bills ? `${counts.bills} bill${counts.bills === 1 ? '' : 's'} remind before they're due` : 'Add bills in Money', href: '/money/bills' },
    { icon: 'school-outline', title: 'Attendance', sub: counts.attendance ? `Mark classes at ${counts.attendance} on class days` : 'Off', href: '/attendance/setup' },
  ] : [];

  return (
    <Screen>
      <Card accent={n.enabled}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T v="h3">Notifications</T>
            <T v="small">Scheduled on this phone only</T>
          </View>
          <Switch value={n.enabled} onValueChange={(on) => { haptic.select(); updateNotify(on ? {} : { enabled: false }, on); }} />
        </Row>
        {n.enabled && (
          <Segmented value={n.tone} onChange={(tone) => updateNotify({ tone })} options={[{ key: 'hard', label: '🔥 Hard coach' }, { key: 'gentle', label: '🙂 Gentle' }]} />
        )}
      </Card>

      {n.enabled && (() => {
        const today = dayKey();
        const on = !!n.holidayUntil && n.holidayUntil >= today;
        const until = (d: number) => dayKey(Date.now() + d * DAY_MS);
        const nice = on ? new Date(`${n.holidayUntil}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
        return (
          <Card accent={on}>
            <T v="h3">🏖️ Holiday mode</T>
            <T v="small">{on ? `Gym, water, weigh-in, meal and evening reminders paused through ${nice}. Tasks, bills and habits still remind you.` : 'Off on a trip? Pause fitness reminders for a while.'}</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {([['Off', 0], ['Today', 0.0001], ['3 days', 2], ['1 week', 6], ['2 weeks', 13]] as const).map(([label, d]) => {
                const v = d === 0 ? null : until(Math.floor(d));
                return <Tag key={label} label={label} selected={on ? n.holidayUntil === v : v === null}
                  onPress={() => { haptic.select(); updateNotify({ holidayUntil: v }); if (v) toast(`Fitness reminders paused through ${new Date(`${v}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`); }} />;
              })}
            </Row>
          </Card>
        );
      })()}

      <Group title="Fitness" footer="Also on the bell next to water, weigh-in, meals and workouts.">
        {FITNESS.map((f, i) => {
          const r = REMINDERS[f.kind], on = n.enabled && r.on(n);
          return (
            <View key={f.kind}>
              <RowItem icon={f.icon} color={f.color ? c[f.color] : undefined} title={r.title} sub={on ? r.summary(n) : 'Off'} last={i === FITNESS.length - 1 && open !== f.kind}
                onPress={on ? () => setOpen(open === f.kind ? null : f.kind) : undefined} right={<ReminderSwitch kind={f.kind} />} />
              {open === f.kind && on && <View style={{ paddingBottom: 12 }}><ReminderControls kind={f.kind} /></View>}
            </View>
          );
        })}
      </Group>

      <Group fields title="Your reminders">
        {n.custom.map((r) => (
          <Row key={r.id} style={{ justifyContent: 'space-between' }}>
            <Icon name="alarm-outline" color={c.accent} />
            <View style={{ flex: 1 }}>
              <T numberOfLines={1}>{r.label}</T>
              <T v="small">{r.days.length === 7 ? 'Every day' : r.days.map((d) => DAYS[d]).join(' ')}</T>
            </View>
            <TimePill value={r.time} onCommit={(t) => updateNotify({ custom: n.custom.map((x) => (x.id === r.id ? { ...x, time: t } : x)) })} />
            <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel={`Delete ${r.label}`} onPress={() => removeCustom(r.id, r.label)}>
              <Icon name="close" color={c.muted} />
            </Pressable>
          </Row>
        ))}
        <Row>
          <Input placeholder="e.g. Take creatine" value={rem.label} onChangeText={(label) => setRem({ ...rem, label })} />
          <TimePill value={rem.time} onCommit={(time) => setRem({ ...rem, time })} />
        </Row>
        <Btn small kind="secondary" icon="add" title="Add reminder" disabled={!rem.label.trim() || !validTime(rem.time)}
          onPress={async () => {
            if (await updateNotify({ custom: [...n.custom, { id: uuid(), label: rem.label.trim(), time: rem.time, days: [0, 1, 2, 3, 4, 5, 6] }] }, true)) {
              setRem({ label: '', time: '08:00' });
              haptic.success();
            }
          }} />
      </Group>

      {counts && (
        <Group title="Set where they live">
          {modules.map((m, i) => <RowItem key={m.title} icon={m.icon} title={m.title} sub={m.sub} onPress={() => router.push(m.href)} last={i === modules.length - 1} />)}
        </Group>
      )}
    </Screen>
  );
}
