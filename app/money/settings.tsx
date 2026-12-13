import { Stack, router } from 'expo-router';
import { getPref, setPref } from '@/database/repositories/money';
import { useQuery } from '@/hooks/useQuery';
import { Card, Loading, Row, RowItem, Screen, T } from '@/components/ui';
import { Switch } from '@/components/nm/switch';
import { Alert } from '@/components/Dialog';
import { localAuth } from '@/components/money/native';
import { haptic } from '@/components/motion';

/** Money settings: Face ID lock and links to categories/budgets and accounts. */
export default function MoneySettings() {
  const { data, reload } = useQuery(async () => ({ lock: (await getPref('lock')) === '1' }));
  const la = localAuth();
  if (!data) return <Loading />;

  async function toggle(on: boolean) {
    if (on) {
      if (!la) return Alert.alert('Not in this build', 'Face ID lock works in the iPhone build of Kaizen.');
      if (!(await la.hasHardwareAsync()) || !(await la.isEnrolledAsync())) return Alert.alert('Face ID not set up', 'Set up Face ID or a passcode in iPhone Settings first.');
      const r = await la.authenticateAsync({ promptMessage: 'Turn on Money lock' });
      if (!r.success) return;
    }
    await setPref('lock', on ? '1' : null);
    if (on) haptic.success(); else haptic.tap();
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Money settings' }} />
      <Card style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h3" style={{ flex: 1 }}>Lock with Face ID</T>
          <Switch value={data.lock} onValueChange={toggle} />
        </Row>
        <T v="small">Asks for Face ID (or your passcode) when you open Money, and again after the app has been in the background.</T>
      </Card>
      <Card>
        <RowItem icon="pie-chart-outline" title="Budgets & categories" onPress={() => router.push('/money/budgets')} />
        <RowItem icon="business-outline" title="Accounts" onPress={() => router.push('/money/accounts')} last />
      </Card>
      <T v="small">Money data stays on this phone, and in your own Supabase project only if you turned on sync.</T>
    </Screen>
  );
}
