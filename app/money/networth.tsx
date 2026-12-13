import { useState } from 'react';
import { Dimensions, View } from 'react-native';
import { Stack } from 'expo-router';
import { deleteHolding, netWorthData, saveHolding, type Holding } from '@/database/repositories/money';
import { fmtINR, toPaise } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Info, Input, Loading, Press, Row, Screen, T } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const KINDS: { key: Holding['kind']; label: string }[] = [
  { key: 'sip', label: 'SIP' }, { key: 'mf', label: 'Mutual fund' }, { key: 'stock', label: 'Stocks' }, { key: 'fd', label: 'FD/RD' },
  { key: 'ppf', label: 'PPF/EPF' }, { key: 'gold', label: 'Gold' }, { key: 'crypto', label: 'Crypto' }, { key: 'other', label: 'Other' },
];
type Edit = { id?: string; name: string; kind: Holding['kind']; invested: string; value: string; monthly: string };

/** Net worth = accounts + investments + money owed to you − money you owe. Investment values are updated by hand. */
export default function NetWorth() {
  const c = useColors();
  const { data, reload } = useQuery(() => netWorthData());
  const [edit, setEdit] = useState<Edit | null>(null);
  if (!data) return <Loading />;
  const gain = data.value - data.invested;

  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) { haptic.error(); return Alert.alert('Name?', 'e.g. Nifty 50 index fund'); }
    const invested = toPaise(edit.invested) ?? 0;
    await saveHolding({ id: edit.id, name: edit.name.trim(), kind: edit.kind, invested_paise: invested, value_paise: toPaise(edit.value) ?? invested, monthly_paise: toPaise(edit.monthly) });
    haptic.success();
    setEdit(null); reload();
  }

  const line = (label: string, v: number, color?: string) => (
    <Row style={{ justifyContent: 'space-between' }}><T v="small" color={c.text}>{label}</T><T v="small" color={color}>{fmtINR(v)}</T></Row>
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Net worth' }} />
      <Card style={{ alignItems: 'center', gap: 4 }}>
        <T v="small">NET WORTH</T>
        <T v="big" color={data.total < 0 ? c.danger : c.text}>{fmtINR(data.total)}</T>
      </Card>
      <Card style={{ gap: 8 }}>
        {line('Accounts', data.cash)}
        {line('Investments', data.value)}
        {data.receivable > 0 && line('Owed to you', data.receivable, c.good)}
        {data.payable > 0 && line('You owe', -data.payable, c.warn)}
      </Card>

      <CardSection title="Investments" icon="trending-up-outline" color={c.carbs}
        right={<Info title="Investments" text="Add SIPs, mutual funds, stocks, FDs, PPF, gold. Update the current value now and then (from your broker or app); Kaizen shows the gain and adds it to your net worth." />}>
        {data.holdings.length === 0 ? <T v="muted">Nothing yet.</T> : (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="small">{`Invested ${fmtINR(data.invested)}`}</T>
              <T v="small" color={gain >= 0 ? c.good : c.danger}>{`${gain >= 0 ? '+' : ''}${fmtINR(gain)}${data.invested ? ` (${((gain / data.invested) * 100).toFixed(1)}%)` : ''}`}</T>
            </Row>
            {data.holdings.map((h) => {
              const g = h.value_paise - h.invested_paise;
              return (
                <Press key={h.id} accessibilityLabel={`Update ${h.name}`} scaleTo={0.98}
                  onPress={() => setEdit({ id: h.id, name: h.name, kind: h.kind, invested: String(h.invested_paise / 100), value: String(h.value_paise / 100), monthly: h.monthly_paise ? String(h.monthly_paise / 100) : '' })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1}>{h.name}</T>
                    <T v="small">{`${KINDS.find((k) => k.key === h.kind)?.label}${h.monthly_paise ? ` · ${fmtINR(h.monthly_paise)}/mo` : ''}${h.value_day ? ` · updated ${h.value_day.slice(5)}` : ''}`}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T>{fmtINR(h.value_paise)}</T>
                    <T v="small" color={g >= 0 ? c.good : c.danger}>{`${g >= 0 ? '+' : ''}${fmtINR(g)}`}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={c.muted} />
                </Press>
              );
            })}
          </>
        )}
        <Btn small kind="secondary" title="Add investment" icon="add" onPress={() => setEdit({ name: '', kind: 'sip', invested: '', value: '', monthly: '' })} />
      </CardSection>

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Update investment' : 'New investment'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
        {edit && (
          <Card style={{ gap: 12 }}>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{KINDS.map((k) => <Tag key={k.key} label={k.label} size="sm" selected={edit.kind === k.key} onPress={() => setEdit({ ...edit, kind: k.key })} />)}</Row>
            <Input label="Name" value={edit.name} onChangeText={(name) => setEdit({ ...edit, name })} placeholder="e.g. Parag Parikh Flexi Cap" />
            <Input label="Invested so far (₹)" value={edit.invested} onChangeText={(invested) => setEdit({ ...edit, invested })} keyboardType="decimal-pad" />
            <Input label="Current value (₹)" value={edit.value} onChangeText={(value) => setEdit({ ...edit, value })} keyboardType="decimal-pad" placeholder="Same as invested if unknown" />
            {(edit.kind === 'sip' || edit.kind === 'ppf') && <Input label="Monthly amount (₹)" value={edit.monthly} onChangeText={(monthly) => setEdit({ ...edit, monthly })} keyboardType="decimal-pad" />}
            <Btn title="Save" icon="checkmark" onPress={save} />
            {edit.id && <Btn kind="ghost" title="Remove" icon="trash-outline" onPress={async () => { haptic.heavy(); const undo = await deleteHolding(edit.id!); setEdit(null); reload(); toast(`Removed ${edit.name}`, async () => { await undo(); reload(); }); }} />}
          </Card>
        )}
      </Sheet>
    </Screen>
  );
}
