import { useState } from 'react';
import { Dimensions, View } from 'react-native';
import { Stack } from 'expo-router';
import {
  deleteBill, ignoreSubscription, listAccounts, listBills, payBill, saveBill, subscriptionCandidates, trackSubscription, type BillRow,
} from '@/database/repositories/money';
import { rescheduleNotifications } from '@/services/notifications';
import { fmtINR, monthlyCost, toPaise, type SubCandidate } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { EmptyState } from '@/components/nm/empty-state';
import { Ionicons } from '@expo/vector-icons';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

type Edit = {
  id?: string; name: string; kind: BillRow['kind']; amount: string; freq: BillRow['freq']; due_day: number; due_month: number;
  remind_days: number; account_id: string | null;
};
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });
const when = (d: number) => (d < 0 ? `${-d}d overdue` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);

/** Recurring bills, subscriptions and EMIs: next due date, reminders, one-tap "paid" that logs the expense. */
export default function Bills() {
  const c = useColors();
  const { data, reload } = useQuery(async () => {
    const [bills, accounts, subs] = await Promise.all([listBills(), listAccounts(), subscriptionCandidates()]);
    return { bills, accounts, subs };
  });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [gone, setGone] = useState<Set<string>>(() => new Set()); // optimistic: hidden before the write lands
  const [allSubs, setAllSubs] = useState(false);
  if (!data) return <Loading />;
  const monthly = data.bills.reduce((a, b) => a + monthlyCost(b.amount_paise, b.freq), 0);
  const after = async () => { reload(); await rescheduleNotifications(); };
  const subs = data.subs.filter((s) => !gone.has(s.key));
  const act = async (s: SubCandidate, track: boolean) => {
    setGone((g) => new Set(g).add(s.key));
    if (track) haptic.success(); else haptic.tap();
    const undo = track ? await trackSubscription(s) : await ignoreSubscription(s.key);
    if (track) await after();
    toast(track ? `Tracking ${s.name}` : `Ignored ${s.name}`, async () => {
      await undo();
      setGone((g) => { const n = new Set(g); n.delete(s.key); return n; });
      await after();
    });
  };
  const pay = async (b: BillRow) => {
    haptic.success();
    const undo = await payBill(b);
    await after();
    toast(`Paid ${b.name} · ${fmtINR(b.amount_paise)} logged`, async () => { await undo(); await after(); });
  };
  const remove = async (id: string, name: string) => {
    haptic.heavy();
    const undo = await deleteBill(id);
    setEdit(null);
    await after();
    toast(`Deleted ${name}`, async () => { await undo(); await after(); });
  };

  async function save() {
    if (!edit) return;
    const amount_paise = toPaise(edit.amount);
    if (!edit.name.trim() || !amount_paise) { haptic.error(); return Alert.alert('Name and amount', 'e.g. Netflix, ₹649.'); }
    await saveBill({
      id: edit.id, name: edit.name.trim(), kind: edit.kind, amount_paise, freq: edit.freq, due_day: edit.due_day,
      due_month: edit.freq === 'yearly' ? edit.due_month : null, remind_days: edit.remind_days,
      category_id: edit.kind === 'subscription' ? 'mcat_subscriptions' : edit.kind === 'emi' ? 'mcat_bills' : 'mcat_bills', account_id: edit.account_id,
    });
    haptic.success();
    setEdit(null); await after();
  }
  const newBill = () => setEdit({ name: '', kind: 'subscription', amount: '', freq: 'monthly', due_day: new Date().getDate(), due_month: new Date().getMonth() + 1, remind_days: 2, account_id: data.accounts[0]?.id ?? null });

  const due = data.bills.filter((b) => b.inDays <= 7);
  return (
    <Screen footer={<Btn title="Add bill or subscription" icon="add" onPress={newBill} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: 'Bills & subscriptions' }} />
      <View style={{ gap: 2 }}>
        <T v="small">RECURRING, PER MONTH</T>
        <T v="big">{fmtINR(monthly)}</T>
        {due.length > 0 && <T v="small" color={c.warn}>{`${due.length} due this week · ${fmtINR(due.reduce((a, b) => a + b.amount_paise, 0))}`}</T>}
      </View>
      {subs.length > 0 && (
        <Card accent style={{ gap: 10 }}>
          <T v="small">LOOKS LIKE A SUBSCRIPTION</T>
          {(allSubs ? subs : subs.slice(0, 3)).map((s) => (
            <View key={s.key} style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T v="h3" numberOfLines={1}>{s.name}</T>
                  <T v="small">{`${fmtINR(s.amount_paise)} · ${s.freq} · paid ${s.count}× · next ~${fmtDate(s.next)}`}</T>
                </View>
              </Row>
              <Row gap={8}>
                <View style={{ flex: 1 }}><Btn small title="Track" icon="add" onPress={() => act(s, true)} /></View>
                <View style={{ flex: 1 }}><Btn small kind="secondary" title="Ignore" onPress={() => act(s, false)} /></View>
              </Row>
            </View>
          ))}
          {subs.length > 3 && !allSubs && <Btn small kind="ghost" title={`Show all ${subs.length}`} onPress={() => { haptic.select(); setAllSubs(true); }} />}
        </Card>
      )}
      {data.bills.length === 0 && (
        <EmptyState icon={<Ionicons name="receipt-outline" size={36} color={c.accent} />} title="No bills yet"
          description="Add rent, phone, internet, Netflix, gym, EMIs… You get a reminder before each one, and tapping Paid logs it." />
      )}
      {data.bills.map((b) => (
        <Card key={b.id} style={{ gap: 8 }} onPress={() => setEdit({ id: b.id, name: b.name, kind: b.kind, amount: String(b.amount_paise / 100), freq: b.freq, due_day: b.due_day, due_month: b.due_month ?? 1, remind_days: b.remind_days, account_id: b.account_id })}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="h3">{b.name}</T>
              <T v="small">{`${fmtINR(b.amount_paise)} · ${b.freq} · ${b.kind}`}</T>
            </View>
            <T v="small" color={b.inDays < 0 ? c.danger : b.inDays <= 1 ? c.warn : c.muted}>{when(b.inDays)}</T>
          </Row>
          {b.inDays <= 7 && (
            <Btn small title={`Paid ${fmtINR(b.amount_paise)}`} icon="checkmark" onPress={() => pay(b)} />
          )}
        </Card>
      ))}

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit bill' : 'New bill'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
        {edit && (
          <Card style={{ gap: 12 }}>
            <Row gap={6}>{(['subscription', 'bill', 'emi'] as const).map((k) => <Tag key={k} label={k === 'emi' ? 'EMI' : k[0].toUpperCase() + k.slice(1)} selected={edit.kind === k} onPress={() => setEdit({ ...edit, kind: k })} />)}</Row>
            <Input label="Name" value={edit.name} onChangeText={(name) => setEdit({ ...edit, name })} placeholder="e.g. Netflix" />
            <Input label="Amount (₹)" value={edit.amount} onChangeText={(amount) => setEdit({ ...edit, amount })} keyboardType="decimal-pad" />
            <Row gap={6}>{(['weekly', 'monthly', 'yearly'] as const).map((f) => <Tag key={f} label={f} selected={edit.freq === f} onPress={() => setEdit({ ...edit, freq: f, due_day: f === 'weekly' ? Math.min(edit.due_day, 6) : edit.due_day })} />)}</Row>
            {edit.freq === 'weekly' ? (
              <Row gap={6} style={{ flexWrap: 'wrap' }}>{DOW.map((d, i) => <Tag key={d} label={d} selected={edit.due_day === i} onPress={() => setEdit({ ...edit, due_day: i })} />)}</Row>
            ) : (
              <>
                {edit.freq === 'yearly' && <Row gap={6} style={{ flexWrap: 'wrap' }}>{MONTHS.map((m, i) => <Tag key={m} label={m} size="sm" selected={edit.due_month === i + 1} onPress={() => setEdit({ ...edit, due_month: i + 1 })} />)}</Row>}
                <Input label="Due on day of month (1–31)" value={String(edit.due_day)} keyboardType="number-pad"
                  onChangeText={(v) => setEdit({ ...edit, due_day: Math.min(31, Math.max(1, Number(v.replace(/\D/g, '')) || 1)) })} />
              </>
            )}
            <T v="small">REMIND ME</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{[0, 1, 2, 3, 7].map((d) => <Tag key={d} label={d === 0 ? 'On the day' : `${d}d before`} selected={edit.remind_days === d} onPress={() => setEdit({ ...edit, remind_days: d })} />)}</Row>
            <T v="small">PAID FROM</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{data.accounts.map((a) => <Tag key={a.id} label={a.name} selected={edit.account_id === a.id} onPress={() => setEdit({ ...edit, account_id: a.id })} />)}</Row>
            <Btn title="Save" icon="checkmark" onPress={save} />
            {edit.id && <Btn kind="ghost" title="Delete" icon="trash-outline" onPress={() => remove(edit.id!, edit.name)} />}
          </Card>
        )}
      </Sheet>
    </Screen>
  );
}
