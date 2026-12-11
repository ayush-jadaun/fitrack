import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { Switch } from '@/components/nm/switch';
import { uuid } from '@/database/db';
import { useSettings, type Settings } from '@/hooks/useSettings';
import { requestNotificationPermission, rescheduleNotifications } from '@/services/notifications';
import { DAYS, DayPicker, TimePill, validTime } from '@/components/fields';
import { useColors } from '@/components/theme';
import { Btn, Card, Icon, Input, Row, RowItem, Screen, Segmented, T } from '@/components/ui';

export default function NotificationSettings() {
  const c = useColors();
  const s = useSettings();
  const n = s.notify;
  const [open, setOpen] = useState<string | null>(null);
  const [rem, setRem] = useState({ label: '', time: '08:00' });
  const set = async (p: Partial<Settings['notify']>) => { await s.update({ notify: { ...n, ...p } }); rescheduleNotifications(); };

  return (
    <Screen>
      <Card accent={n.enabled}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T v="h2">Notifications</T>
            <T v="small">Scheduled on this phone only</T>
          </View>
          <Switch value={n.enabled} onValueChange={async (on) => {
            if (on && !(await requestNotificationPermission())) return Alert.alert('Permission denied', 'Allow notifications for Kaizen in system settings.');
            set({ enabled: on });
          }} />
        </Row>
        {n.enabled && (
          <Segmented value={n.tone} onChange={(tone) => set({ tone })} options={[{ key: 'hard', label: '🔥 Hard coach' }, { key: 'gentle', label: '🙂 Gentle' }]} />
        )}
      </Card>

      {n.enabled && (<>
        <Card style={{ paddingVertical: 4 }}>
          <RowItem icon="scale-outline" title="Weigh-in" sub={n.weighIn ? `Every morning at ${n.weighIn}` : 'Off'}
            right={<Row gap={8}>{n.weighIn && <TimePill value={n.weighIn} onCommit={(t) => set({ weighIn: t })} />}<Switch value={!!n.weighIn} onValueChange={(on) => set({ weighIn: on ? '07:30' : null })} /></Row>} />
          <RowItem icon="water-outline" color={c.protein} title="Water" sub={n.waterEveryH ? `Every ${n.waterEveryH} h · ${n.waterFrom}–${n.waterTo}` : 'Off'}
            onPress={n.waterEveryH ? () => setOpen(open === 'water' ? null : 'water') : undefined}
            right={<Switch value={n.waterEveryH > 0} onValueChange={(on) => set({ waterEveryH: on ? 2 : 0 })} />} />
          {open === 'water' && n.waterEveryH > 0 && (
            <View style={{ gap: 10, paddingBottom: 12 }}>
              <Segmented value={`${n.waterEveryH}`} onChange={(v) => set({ waterEveryH: Number(v) })} options={['1', '1.5', '2', '3'].map((h) => ({ key: h, label: `${h} h` }))} />
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="muted">From</T><TimePill value={n.waterFrom} onCommit={(t) => set({ waterFrom: t })} />
                <T v="muted">until</T><TimePill value={n.waterTo} onCommit={(t) => set({ waterTo: t })} />
              </Row>
            </View>
          )}
          <RowItem icon="restaurant-outline" color={c.carbs} title="Log your lunch" sub="14:00, only if nothing is logged" right={<Switch value={n.meals} onValueChange={(meals) => set({ meals })} />} />
          <RowItem icon="moon-outline" color="#B39DDB" title="Evening check" sub={n.eveningCheck ? `Protein & calories left · ${n.eveningCheck}` : 'Off'} last
            right={<Row gap={8}>{n.eveningCheck && <TimePill value={n.eveningCheck} onCommit={(t) => set({ eveningCheck: t })} />}<Switch value={!!n.eveningCheck} onValueChange={(on) => set({ eveningCheck: on ? '20:30' : null })} /></Row>} />
        </Card>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View><T v="h3">Training reminder</T><T v="small">Follows your weekly plan when set</T></View>
            <TimePill value={n.workoutTime} onCommit={(t) => set({ workoutTime: t })} />
          </Row>
          <DayPicker value={n.workoutDays} onChange={(workoutDays) => set({ workoutDays })} />
        </Card>

        <Card>
          <T v="h3">Your reminders</T>
          {n.custom.map((r) => (
            <Row key={r.id} style={{ justifyContent: 'space-between' }}>
              <Icon name="alarm-outline" color={c.accent} />
              <View style={{ flex: 1 }}>
                <T>{r.label}</T>
                <T v="small">{r.days.length === 7 ? 'Every day' : r.days.map((d) => DAYS[d]).join(' ')}</T>
              </View>
              <TimePill value={r.time} onCommit={(t) => set({ custom: n.custom.map((x) => (x.id === r.id ? { ...x, time: t } : x)) })} />
              <Pressable hitSlop={10} onPress={() => set({ custom: n.custom.filter((x) => x.id !== r.id) })}><Icon name="close" color={c.muted} /></Pressable>
            </Row>
          ))}
          <Row>
            <Input placeholder="e.g. Take creatine" value={rem.label} onChangeText={(label) => setRem({ ...rem, label })} />
            <TimePill value={rem.time} onCommit={(time) => setRem({ ...rem, time })} />
          </Row>
          <Btn small kind="secondary" icon="add" title="Add reminder" disabled={!rem.label.trim() || !validTime(rem.time)}
            onPress={() => { set({ custom: [...n.custom, { id: uuid(), label: rem.label.trim(), time: rem.time, days: [0, 1, 2, 3, 4, 5, 6] }] }); setRem({ label: '', time: '08:00' }); }} />
        </Card>
      </>)}
    </Screen>
  );
}
