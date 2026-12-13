import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  addPerson, addTxn, categoryForMerchant, categoryUsage, deleteTxn, getTxn, listAccounts, listPeople, recentMerchants, updateTxn,
  type TxnInput,
} from '@/database/repositories/money';
import { dayKey } from '@/database/db';
import { KIND_LABEL, addDays, fmtINR, toPaise, type Kind } from '@/features/money/money';
import { parseBankSms } from '@/features/money/parse';
import { reloadAllQueries, useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Loading, Press, Row, Screen, Segmented, T } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { removeTxn } from '@/components/money/TxnItem';

type Params = {
  id?: string; amount?: string; type?: string; merchant?: string; account?: string; note?: string;
  sms?: string; auto?: string; category?: string; person?: string; kind?: string;
};
const MORE: Kind[] = ['transfer', 'lend', 'borrow', 'settle_in', 'settle_out'];
const kindFrom = (t?: string): Kind | null =>
  !t ? null : /^(debit|dr|expense|spent)$/i.test(t) ? 'expense' : /^(credit|cr|income|received)$/i.test(t) ? 'income'
    : (['transfer', 'lend', 'borrow', 'settle_in', 'settle_out'] as string[]).includes(t) ? (t as Kind) : null;
const fmtDay = (d: string) => (d === dayKey() ? 'Today' : d === addDays(dayKey(), -1) ? 'Yesterday'
  : new Date(`${d}T00:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));

/**
 * Add or edit a transaction. Two taps for the common case: type the amount, tap a category (saves).
 * Deep link for iPhone Shortcuts: kaizen://money/add?amount=250&type=debit&merchant=Swiggy&auto=1
 * or pass the whole bank SMS: kaizen://money/add?sms=<text>&auto=1 (see Money → Shortcut setup).
 */
export default function AddTxn() {
  const p = useLocalSearchParams<Params>();
  const sms = useMemo(() => (p.sms ? parseBankSms(p.sms) : null), [p.sms]);
  const { data } = useQuery(async () => {
    const [accounts, expenseCats, incomeCats, merchants, people, existing] = await Promise.all([
      listAccounts(), categoryUsage('expense'), categoryUsage('income'), recentMerchants(), listPeople(), p.id ? getTxn(p.id) : null,
    ]);
    return { accounts, expenseCats, incomeCats, merchants, people, existing };
  }, [p.id]);
  if (!data) return <Loading />;
  return <Form key={p.id ?? 'new'} data={data} p={p} sms={sms} />;
}

type Data = {
  accounts: Awaited<ReturnType<typeof listAccounts>>; expenseCats: Awaited<ReturnType<typeof categoryUsage>>;
  incomeCats: Awaited<ReturnType<typeof categoryUsage>>; merchants: Awaited<ReturnType<typeof recentMerchants>>;
  people: Awaited<ReturnType<typeof listPeople>>; existing: Awaited<ReturnType<typeof getTxn>>;
};

/** The form, initialised from the loaded data (edit) or the params / SMS (new). */
function Form({ data, p, sms }: { data: Data; p: Params; sms: ReturnType<typeof parseBankSms> }) {
  const c = useColors();
  const e = data.existing;
  const byParam = p.account ? data.accounts.find((a) => a.id === p.account || a.name.toLowerCase().includes(p.account!.toLowerCase())) : null;
  const byLast4 = sms?.last4 ? data.accounts.find((a) => a.name.includes(sms.last4!)) : null;
  const initialKind: Kind = e?.kind ?? kindFrom(p.kind ?? p.type) ?? sms?.kind ?? 'expense';

  const [kind, setKind] = useState<Kind>(initialKind);
  const [amount, setAmount] = useState(e ? String(e.amount_paise / 100) : p.amount ?? (sms ? String(sms.amount_paise / 100) : ''));
  const [merchant, setMerchant] = useState(e ? e.merchant ?? '' : p.merchant ?? sms?.merchant ?? '');
  const [note, setNote] = useState(e ? e.note ?? '' : p.note ?? '');
  const [day, setDay] = useState(e?.day ?? dayKey());
  const [account, setAccount] = useState<string | null>(e ? e.account_id : (byParam ?? byLast4 ?? data.accounts[0])?.id ?? null);
  const [toAccount, setToAccount] = useState<string | null>(e ? e.to_account_id : data.accounts[1]?.id ?? null);
  const [category, setCategory] = useState<string | null>(e ? e.category_id : p.category ?? null);
  const [person, setPerson] = useState<string | null>(e ? e.person_id : p.person ?? null);
  const [newPerson, setNewPerson] = useState('');
  const [details, setDetails] = useState(!!e || MORE.includes(initialKind));
  const [saved, setSaved] = useState<{ id: string; text: string } | null>(null);
  const autoDone = useRef(false);

  const input = (cat: string | null = category): TxnInput | null => {
    const amount_paise = toPaise(amount);
    if (!amount_paise) return null;
    const flow = kind === 'expense' || kind === 'income';
    return {
      kind, amount_paise, day, note, merchant: merchant || null,
      account_id: account, to_account_id: kind === 'transfer' ? toAccount : null,
      category_id: flow ? cat ?? (kind === 'expense' ? 'mcat_other' : 'mcat_other_in') : null,
      person_id: flow || kind === 'transfer' ? null : person,
      source: p.sms ? 'sms' : 'manual',
    };
  };

  async function save(cat?: string | null) {
    const i = input(cat);
    const oops = (title: string, msg: string) => { haptic.error(); Alert.alert(title, msg); };
    if (!i) return oops('Amount?', 'Type how much it was.');
    if (kind === 'transfer' && (!i.account_id || !i.to_account_id || i.account_id === i.to_account_id)) return oops('Pick two accounts', 'A transfer moves money between two different accounts.');
    if (MORE.includes(kind) && kind !== 'transfer') {
      if (!i.person_id && newPerson.trim()) i.person_id = await addPerson(newPerson);
      if (!i.person_id) return oops('Who?', 'Pick or add the person.');
    }
    if (data.existing) await updateTxn(data.existing.id, i);
    else await addTxn(i);
    haptic.success();
    if (router.canGoBack()) router.back(); else router.replace('/money');
  }

  // Shortcut automation: save straight away, then show what was logged (with undo / edit)
  useEffect(() => {
    if (autoDone.current || p.auto !== '1' || p.id) return;
    autoDone.current = true;
    (async () => {
      const amount_paise = toPaise(amount);
      if (!amount_paise) return; // nothing parseable: fall back to the normal form
      const cat = kind === 'expense' || kind === 'income' ? (merchant ? await categoryForMerchant(merchant) : null) : null;
      const i = input(cat);
      if (!i) return;
      const acc = data.accounts.find((a) => a.id === i.account_id);
      const id = await addTxn(i);
      haptic.success();
      setSaved({ id, text: `${kind === 'income' ? '+' : '−'}${fmtINR(amount_paise)}${merchant ? ` · ${merchant}` : ''}${acc ? ` · ${acc.name}` : ''}` });
    })();
  });

  const title = data.existing ? 'Edit' : 'Add';

  if (saved) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Logged' }} />
        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
          <Ionicons name="checkmark-circle" size={48} color={c.good} />
          <T v="h2">{saved.text}</T>
          <T v="small">Saved from your bank SMS</T>
        </Card>
        <Row gap={10}>
          <Btn kind="secondary" title="Undo" icon="arrow-undo-outline" style={{ flex: 1 }} onPress={async () => { haptic.tap(); await deleteTxn(saved.id); router.replace('/money'); }} />
          <Btn kind="secondary" title="Edit" icon="create-outline" style={{ flex: 1 }} onPress={() => router.replace({ pathname: '/money/add', params: { id: saved.id } })} />
        </Row>
        <Btn title="Done" onPress={() => router.replace('/money')} />
      </Screen>
    );
  }

  const cats = kind === 'income' ? data.incomeCats : data.expenseCats;
  const flow = kind === 'expense' || kind === 'income';
  const quick = flow && !details && !data.existing;

  return (
    <Screen footer={quick ? undefined : <Btn title={data.existing ? 'Save changes' : 'Save'} icon="checkmark" onPress={() => save()} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: `${title} ${flow ? KIND_LABEL[kind].toLowerCase() : 'entry'}` }} />
      <Segmented value={(flow ? kind : 'more') as 'expense' | 'income' | 'more'} onChange={(k) => { if (k === 'more') { setKind('transfer'); setDetails(true); } else setKind(k as Kind); }}
        options={[{ key: 'expense', label: 'Expense' }, { key: 'income', label: 'Income' }, { key: 'more', label: 'More' }]} />
      {!flow && (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {MORE.map((k) => <Tag key={k} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setKind(k)} />)}
        </Row>
      )}

      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Row gap={4} style={{ alignItems: 'center' }}>
          <T v="big" color={c.muted}>₹</T>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" autoFocus={!data.existing && !p.amount && !p.sms}
            placeholder="0" placeholderTextColor={c.muted} selectTextOnFocus
            style={{ color: c.text, fontSize: 48, fontWeight: '800', minWidth: 120, textAlign: 'center', fontVariant: ['tabular-nums'] }} />
        </Row>
        {p.sms && !sms && <T v="small" color={c.warn}>Couldn’t read that SMS. Check the amount.</T>}
      </View>

      {flow && (
        <View style={{ gap: 8 }}>
          {quick && <T v="small">Tap a category to save</T>}
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {cats.map((cat) => {
              const on = category === cat.id;
              return (
                <Press key={cat.id} haptics={false} onPress={() => { if (quick) save(cat.id); else { haptic.select(); setCategory(cat.id); } }} accessibilityLabel={cat.name}
                  style={{ width: '23%', alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 14, borderWidth: 1.5,
                    borderColor: on ? c.accent : c.line, backgroundColor: on ? `${c.accent}1F` : c.surface }}>
                  <Ionicons name={cat.icon as keyof typeof Ionicons.glyphMap} size={20} color={on ? c.accent : c.text} />
                  <T v="small" numberOfLines={1} color={on ? c.accent : c.text} style={{ fontSize: 11 }}>{cat.name}</T>
                </Press>
              );
            })}
          </Row>
        </View>
      )}

      {quick ? (
        <Pressable onPress={() => { haptic.select(); setDetails(true); }} hitSlop={8} style={{ alignSelf: 'center' }}>
          <T v="small" color={c.accent}>More details (account, merchant, date, note) ›</T>
        </Pressable>
      ) : null}
      {quick && kind === 'expense' ? (
        <Pressable onPress={() => router.replace({ pathname: '/money/split', params: amount ? { amount } : {} })} hitSlop={8} style={{ alignSelf: 'center' }}>
          <T v="small" color={c.accent}>Split with friends ›</T>
        </Pressable>
      ) : null}
      {quick ? null : (
        <Card style={{ gap: 12 }}>
          {kind === 'transfer' ? (
            <>
              <T v="small">FROM</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>{data.accounts.map((a) => <Tag key={a.id} label={a.name} selected={account === a.id} onPress={() => setAccount(a.id)} />)}</Row>
              <T v="small">TO</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>{data.accounts.map((a) => <Tag key={a.id} label={a.name} selected={toAccount === a.id} onPress={() => setToAccount(a.id)} />)}</Row>
            </>
          ) : (
            <>
              <T v="small">ACCOUNT</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {data.accounts.map((a) => <Tag key={a.id} label={a.name} selected={account === a.id} onPress={() => setAccount(a.id)} />)}
                {!flow && <Tag label="No money moved" selected={account === null} onPress={() => setAccount(null)} />}
              </Row>
            </>
          )}

          {!flow && kind !== 'transfer' && (
            <>
              <T v="small">PERSON</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {data.people.map((x) => <Tag key={x.id} label={x.name} selected={person === x.id} onPress={() => { setPerson(x.id); setNewPerson(''); }} />)}
              </Row>
              <Input placeholder="Or a new name" value={newPerson} onChangeText={(v) => { setNewPerson(v); setPerson(null); }} />
            </>
          )}

          {flow && (
            <>
              <Input label={kind === 'income' ? 'From' : 'Where / merchant'} value={merchant} onChangeText={setMerchant} placeholder={kind === 'income' ? 'e.g. ACME stipend' : 'e.g. Swiggy'} />
              {kind === 'expense' && !merchant && data.merchants.length > 0 && (
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  {data.merchants.map((m) => (
                    <Tag key={m.merchant} label={m.merchant} size="sm" onPress={() => { setMerchant(m.merchant); if (m.category_id) setCategory(m.category_id); }} />
                  ))}
                </Row>
              )}
            </>
          )}

          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => { haptic.select(); setDay(addDays(day, -1)); }} hitSlop={12} accessibilityLabel="Day before"><Ionicons name="chevron-back" size={20} color={c.text} /></Pressable>
            <T v="h3">{fmtDay(day)}</T>
            <Pressable onPress={() => { if (day < dayKey()) { haptic.select(); setDay(addDays(day, 1)); } }} hitSlop={12} disabled={day >= dayKey()} accessibilityLabel="Day after">
              <Ionicons name="chevron-forward" size={20} color={day < dayKey() ? c.text : c.line} />
            </Pressable>
          </Row>
          <Input placeholder="Note (optional)" value={note} onChangeText={setNote} />
        </Card>
      )}

      {data.existing && (
        <Btn kind="ghost" title="Delete" icon="trash-outline" onPress={() => { removeTxn(data.existing!, reloadAllQueries); router.back(); }} />
      )}
    </Screen>
  );
}
