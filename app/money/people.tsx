import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { addPerson, addTxn, deletePerson, deleteTxn, listAccounts, listPeople } from '@/database/repositories/money';
import { fmtINR } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Info, Loading, Press, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { ActionSheet } from '@/components/nm/action-sheet';
import { EmptyState } from '@/components/nm/empty-state';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

type P = Awaited<ReturnType<typeof listPeople>>[number];

/** Lend & borrow: the net position first, then one row per person. Settle is one tap (Undo in the toast); hold a person for more. */
export default function People() {
  const c = useColors();
  const { data: d, reload } = useQuery(async () => { const [people, accounts] = await Promise.all([listPeople(), listAccounts()]); return { people, acc: accounts[0] ?? null }; });
  const data = d?.people;
  const [menu, setMenu] = useState<P | null>(null);
  const totals = useMemo(() => ({
    owed: (data ?? []).filter((p) => p.balance > 0).reduce((a, p) => a + p.balance, 0),
    owe: -(data ?? []).filter((p) => p.balance < 0).reduce((a, p) => a + p.balance, 0),
  }), [data]);
  if (!data) return <Loading />;
  const go = (kind: string, person: string, amount?: number) =>
    router.push({ pathname: '/money/add', params: { kind, person, ...(amount ? { amount: String(amount / 100) } : {}) } });

  const settle = async (p: P) => {
    haptic.success();
    const acc = d?.acc ?? null; // like the form's default: the money moves through your first account
    const id = await addTxn({ kind: p.balance > 0 ? 'settle_in' : 'settle_out', amount_paise: Math.abs(p.balance), person_id: p.id, account_id: acc?.id ?? null, note: 'Settled up' });
    reload();
    toast(`Settled with ${p.name} · ${fmtINR(Math.abs(p.balance))}${acc ? ` · ${acc.name}` : ''}`, async () => { await deleteTxn(id); reload(); });
  };
  const remove = async (p: P) => {
    haptic.heavy();
    const undo = await deletePerson(p.id);
    reload();
    toast(`Removed ${p.name} and their history`, async () => { await undo(); reload(); });
  };
  const net = totals.owed - totals.owe;

  return (
    <Screen footer={<Btn title="Split a bill" icon="git-branch-outline" onPress={() => router.push('/money/split')} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: 'Lend & borrow', headerRight: () => <Info title="How it works" size={20} text={'Lent: you gave someone money (they owe you). Borrowed: they gave you money (you owe them).\nSettle marks it all paid back in one tap; for a part payment hold the person → Settle part.\n\nSplit a bill logs the full bill as your expense and a "Lent" (no money moved) for each friend’s share.'} /> }} />
      <View style={{ gap: 2 }}>
        <T v="small">{net >= 0 ? 'OWED TO YOU, NET' : 'YOU OWE, NET'}</T>
        <T v="big" color={net > 0 ? c.good : net < 0 ? c.warn : c.text}>{fmtINR(Math.abs(net))}</T>
        {totals.owed > 0 && totals.owe > 0 && <T v="small">{`${fmtINR(totals.owed)} owed to you · you owe ${fmtINR(totals.owe)}`}</T>}
      </View>

      {data.length === 0 ? (
        <EmptyState icon={<Ionicons name="people-outline" size={36} color={c.accent} />} title="Nobody here yet"
          description="Add a friend, then log what you lent or borrowed. Or split a bill and their share is tracked for you." />
      ) : (
        <Card style={{ gap: 0 }}>
          {data.map((p, i) => (
            <Press key={p.id} haptics={false} onPress={() => router.push({ pathname: '/money/transactions', params: { person: p.id } })}
              onLongPress={() => { haptic.select(); setMenu(p); }} scaleTo={0.98}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i === data.length - 1 ? 0 : 1, borderColor: c.line }}>
              <View style={{ flex: 1 }}>
                <T v="h3" numberOfLines={1}>{p.name}</T>
                <T v="small" color={p.balance > 0 ? c.good : p.balance < 0 ? c.warn : c.muted}>
                  {p.balance > 0 ? `owes you ${fmtINR(p.balance)}` : p.balance < 0 ? `you owe ${fmtINR(-p.balance)}` : 'settled'}
                </T>
              </View>
              {p.balance !== 0 && <Btn small title="Settle" onPress={() => settle(p)} />}
            </Press>
          ))}
        </Card>
      )}
      <Btn kind="ghost" title="Add person" icon="person-add-outline" onPress={() => Alert.prompt('Add person', undefined, async (name) => { if (name.trim()) { await addPerson(name); haptic.success(); reload(); } })} />
      {data.length > 0 && <T v="small" style={{ textAlign: 'center' }}>Hold a person for lent, borrowed, part payments or remove.</T>}

      <ActionSheet isOpen={!!menu} onClose={() => setMenu(null)} title={menu?.name}
        actions={menu ? [
          { label: 'Lent them money', onPress: () => go('lend', menu.id) },
          { label: 'Borrowed from them', onPress: () => go('borrow', menu.id) },
          ...(menu.balance !== 0 ? [{ label: 'Settle part of it', onPress: () => go(menu.balance > 0 ? 'settle_in' : 'settle_out', menu.id) }] : []),
          { label: 'Remove (and their history)', variant: 'destructive' as const, onPress: () => remove(menu) },
        ] : []} />
    </Screen>
  );
}
