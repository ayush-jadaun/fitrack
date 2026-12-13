import { useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { addPerson, categoryUsage, listAccounts, listPeople, saveSplit } from '@/database/repositories/money';
import { fmtINR, splitBill, toPaise } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';

/**
 * Split a bill: the full expense (paid by you) plus a "Lent", no money moved, for each friend's share.
 * Equal split by default with you included; paise that don't divide evenly go on you.
 */
export default function Split() {
  const c = useColors();
  const p = useLocalSearchParams<{ amount?: string; person?: string; note?: string }>();
  const { data, reload } = useQuery(async () => {
    const [people, cats, accounts] = await Promise.all([listPeople(), categoryUsage('expense'), listAccounts()]);
    return { people, cats, accounts };
  });
  const [amount, setAmount] = useState(p.amount ?? '');
  const [note, setNote] = useState(p.note ?? '');
  const [picked, setPicked] = useState<string[]>(p.person ? [p.person] : []);
  const [includeMe, setIncludeMe] = useState(true);
  const [mode, setMode] = useState<'equal' | 'custom'>('equal');
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [category, setCategory] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);

  const total = toPaise(amount) ?? 0;
  const split = useMemo(
    () => splitBill(total, picked.length, includeMe, mode === 'custom' ? picked.map((id) => toPaise(custom[id] ?? '')) : null),
    [total, picked, includeMe, mode, custom],
  );
  if (!data) return <Loading />;
  const cat = category ?? data.cats[0]?.id ?? 'mcat_other';
  const acc = account ?? data.accounts[0]?.id ?? null;
  const name = (id: string) => data.people.find((x) => x.id === id)?.name ?? '';

  const toggle = (id: string) => { haptic.select(); setPicked((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id])); };
  const addFriend = () => Alert.prompt('Add friend', undefined, async (n) => {
    if (!n.trim()) return;
    const id = await addPerson(n);
    setPicked((xs) => (xs.includes(id) ? xs : [...xs, id]));
    reload();
  });

  async function save() {
    const oops = (t: string, m: string) => { haptic.error(); Alert.alert(t, m); };
    if (!total) return oops('Amount?', 'Type the full bill.');
    if (!picked.length) return oops('With whom?', 'Pick at least one friend.');
    if (split.error) return oops('Check the shares', split.error);
    await saveSplit({
      total, category_id: cat, note: note.trim(), account_id: acc,
      shares: picked.map((id, i) => ({ person_id: id, amount_paise: split.shares[i] })),
    });
    haptic.success();
    if (router.canGoBack()) router.back(); else router.replace('/money/people');
  }

  const each = picked.length && total ? (mode === 'equal' ? `${includeMe ? 'Each pays' : 'Each friend pays'} ${fmtINR(split.shares[0])}` : null) : null;

  return (
    <Screen footer={<Btn title="Save split" icon="checkmark" onPress={save} disabled={!total || !picked.length || !!split.error} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: 'Split a bill' }} />
      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Row gap={4} style={{ alignItems: 'center' }}>
          <T v="big" color={c.muted}>₹</T>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus={!p.amount}
            placeholder="0" placeholderTextColor={c.muted} selectTextOnFocus
            style={{ color: c.text, fontSize: 48, fontWeight: '800', minWidth: 120, textAlign: 'center', fontVariant: ['tabular-nums'] }} />
        </Row>
        <T v="small" color={split.error ? c.danger : c.muted}>{split.error ?? each ?? 'Full bill, paid by you'}</T>
      </View>

      <Card style={{ gap: 10 }}>
        <T v="small">WITH</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {data.people.map((x) => <Tag key={x.id} label={x.name} selected={picked.includes(x.id)} haptic={false} onPress={() => toggle(x.id)} />)}
          <Tag label="+ Friend" haptic={false} onPress={addFriend} />
        </Row>
        {data.people.length === 0 && <T v="small">Add the friends you’re splitting with.</T>}
        <Segmented value={mode} onChange={(m) => { haptic.select(); setMode(m); }} options={[{ key: 'equal', label: 'Equally' }, { key: 'custom', label: 'Custom' }]} />
        {mode === 'equal' ? (
          <Tag label="Include me" selected={includeMe} haptic={false} onPress={() => { haptic.select(); setIncludeMe(!includeMe); }} style={{ alignSelf: 'flex-start' }} />
        ) : picked.map((id) => (
          <Input key={id} label={name(id)} value={custom[id] ?? ''} keyboardType="decimal-pad" placeholder="0"
            onChangeText={(v) => setCustom((x) => ({ ...x, [id]: v }))} />
        ))}
        {picked.length > 0 && total > 0 && (
          <View style={{ gap: 4 }}>
            {picked.map((id, i) => (
              <Row key={id} style={{ justifyContent: 'space-between' }}>
                <T v="muted">{name(id)}</T><T v="body">{fmtINR(split.shares[i])}</T>
              </Row>
            ))}
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="muted">You</T><T v="body">{fmtINR(split.me)}</T>
            </Row>
          </View>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <Input placeholder="What was it? (e.g. Dinner at Toit)" value={note} onChangeText={setNote} />
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {data.cats.slice(0, 8).map((x) => <Tag key={x.id} label={x.name} size="sm" selected={cat === x.id} onPress={() => setCategory(x.id)} />)}
        </Row>
        {data.accounts.length > 1 && (
          <>
            <T v="small">PAID FROM</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {data.accounts.map((a) => <Tag key={a.id} label={a.name} size="sm" selected={acc === a.id} onPress={() => setAccount(a.id)} />)}
            </Row>
          </>
        )}
      </Card>

    </Screen>
  );
}
