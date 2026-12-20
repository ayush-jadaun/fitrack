import { Alert } from '@/components/Dialog';
import { Switch } from '@/components/nm/switch';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import { checkForUpdate } from '@/components/UpdatePrompt';
import { useSettings } from '@/hooks/useSettings';
import { connectHealth, syncSteps } from '@/services/health';
import { GOALS } from '@/features/profile/targets';
import { useColors } from '@/components/theme';
import { haptic } from '@/components/motion';
import { Card, Group, Row, RowItem, Screen, T } from '@/components/ui';

export default function SettingsHub() {
  const c = useColors();
  const s = useSettings();
  const goalLabel = GOALS.find((g) => g.key === s.profile.goal)?.label ?? 'Not set';

  return (
    <Screen>
      <Card onPress={() => router.push('/onboarding')} accent>
        <T v="small">YOUR PLAN</T>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h2">{goalLabel}</T>
          <T v="small" color={c.accent}>Recalculate ›</T>
        </Row>
        <T v="muted">{`${s.goals.kcal.toLocaleString()} kcal · ${s.goals.protein} g protein · ${s.goals.weeklyGym} gym/week`}</T>
      </Card>

      <Group title="Fitness">
        <RowItem icon="options-outline" title="Targets & profile" sub="Calories, macros, water, steps" onPress={() => router.push('/settings/targets')} />
        <RowItem icon="footsteps-outline" color="#4FC3F7" title="Steps from Health" last
          right={<Switch value={s.healthEnabled} onValueChange={async (on) => {
            if (!on) return s.update({ healthEnabled: false });
            const r = await connectHealth();
            if (!r.ok) { haptic.error(); return Alert.alert('Could not connect', r.reason); }
            await s.update({ healthEnabled: true });
            haptic.success();
            await syncSteps(30);
          }} />} />
      </Group>

      <Group title="App">
        <RowItem icon="notifications-outline" color="#FFB74D" title="Notifications" sub={!s.notify.enabled ? 'Off' : s.notify.holidayUntil && s.notify.holidayUntil >= new Date().toISOString().slice(0, 10) ? `🏖️ Holiday mode through ${s.notify.holidayUntil.slice(5)}` : `On · ${s.notify.tone === 'hard' ? 'Hard' : 'Gentle'} coach · Holiday mode inside`} onPress={() => router.push('/settings/notifications')} />
        <RowItem icon="color-palette-outline" color="#F06292" title="Units & appearance" sub={`${s.units.weight} · ${s.units.distance} · ${s.theme}`} onPress={() => router.push('/settings/appearance')} last />
      </Group>

      <Group title="Laptop">
        <RowItem icon="desktop-outline" color="#7FD3E6" title="Dreamwalker" sub="Chat with Orbi, approve actions, see your laptop" onPress={() => router.push('/dreamwalker')} last />
      </Group>

      <Group title="Your data" footer="No account, no ads, no tracking. Your data stays on this phone.">
        <RowItem icon="folder-open-outline" color="#FACC15" title="Documents" sub="Calendar, timetables, files" onPress={() => router.push('/docs')} />
        <RowItem icon="archive-outline" color="#4ADE80" title="Data & backup" sub="Backup, restore, export" onPress={() => router.push('/settings/data')} />
        <RowItem icon="cloud-outline" color="#4FC3F7" title="Cloud sync" sub="Optional, your own Supabase" onPress={() => router.push('/settings/sync')} last />
      </Group>

      <Group title="App">
        <RowItem icon="refresh-outline" color="#A78BFA" title="Check for updates"
          sub={`Running ${Updates.createdAt ? Updates.createdAt.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'built-in'} version`}
          onPress={async () => {
            haptic.tap();
            if (!(await checkForUpdate())) Alert.alert('You’re up to date', 'This is the latest version of Kaizen.');
          }} last />
      </Group>
    </Screen>
  );
}
