import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { addPerson, deletePerson, listPeople } from '@/database/repositories/money';
import { fmtINR } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';

/** Lend & borrow: who owes you, whom you owe, and settling up. */
export default function People() {
  const c = useColors();
  const { data, reload } = useQuery(() => listPeople());
  if (!data) return <Loading />;
  const owed = data.filter((p) => p.balance > 0).reduce((a, p) => a + p.balance, 0);
  const owe = -data.filter((p) => p.balance < 0).reduce((a, p) => a + p.balance, 0);
  const go = (kind: string, person: string, amount?: number) =>
    router.push({ pathname: '/money/add', params: { kind, person, ...(amount ? { amount: String(amount / 100) } : {}) } });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Lend & borrow' }} />
      <Row>
        <Card style={{ flex: 1, alignItems: 'center' }}><T v="small">OWED TO YOU</T><T v="h2" color={c.good}>{fmtINR(owed)}</T></Card>
        <Card style={{ flex: 1, alignItems: 'center' }}><T v="small">YOU OWE</T><T v="h2" color={owe ? c.warn : c.text}>{fmtINR(owe)}</T></Card>
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><Btn title="Split a bill" icon="git-branch-outline" onPress={() => router.push('/money/split')} /></View>
        <Info title="How it works" text={'Lent: you gave someone money (they owe you). Borrowed: they gave you money (you owe them).\nGot back / Paid back settle it.\n\nSplit a bill logs the full bill as your expense and a "Lent" (no money moved) for each friend’s share.'} />
      </Row>
      {data.length === 0 && <T v="muted">No one yet. Add a friend, then log what you lent or borrowed.</T>}
      {data.map((p) => (
        <Card key={p.id} style={{ gap: 10 }} onPress={() => router.push({ pathname: '/money/transactions', params: { person: p.id } })}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3">{p.name}</T>
            <T v="small" color={p.balance > 0 ? c.good : p.balance < 0 ? c.warn : c.muted}>
              {p.balance > 0 ? `owes you ${fmtINR(p.balance)}` : p.balance < 0 ? `you owe ${fmtINR(-p.balance)}` : 'settled'}
            </T>
          </Row>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Btn small kind="secondary" title="Lent" onPress={() => go('lend', p.id)} /></View>
            <View style={{ flex: 1 }}><Btn small kind="secondary" title="Borrowed" onPress={() => go('borrow', p.id)} /></View>
            {p.balance !== 0 && (
              <View style={{ flex: 1 }}>
                <Btn small title="Settle" onPress={() => go(p.balance > 0 ? 'settle_in' : 'settle_out', p.id, Math.abs(p.balance))} />
              </View>
            )}
          </Row>
          {p.balance === 0 && (
            <Btn small kind="ghost" title="Remove" onPress={() => Alert.alert(`Remove ${p.name}?`, 'Their history is deleted too.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await deletePerson(p.id); reload(); } },
            ])} />
          )}
        </Card>
      ))}
      <Btn kind="secondary" title="Add person" icon="person-add-outline" onPress={() => Alert.prompt('Add person', undefined, async (name) => { if (name.trim()) { await addPerson(name); reload(); } })} />
    </Screen>
  );
}
