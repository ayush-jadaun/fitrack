import { useState } from 'react';
import { Stack, router } from 'expo-router';
import { archiveAccount, listAccounts, saveAccount, type Account } from '@/database/repositories/money';
import { fmtINR, toPaise } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Loading, Row, RowItem, Screen, T, type IconName } from '@/components/ui';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { Dimensions, View } from 'react-native';

const TYPES: { key: Account['type']; label: string; icon: IconName }[] = [
  { key: 'bank', label: 'Bank', icon: 'business-outline' }, { key: 'cash', label: 'Cash', icon: 'cash-outline' },
  { key: 'card', label: 'Credit card', icon: 'card-outline' }, { key: 'wallet', label: 'Wallet', icon: 'phone-portrait-outline' },
];
type Edit = { id?: string; name: string; type: Account['type']; opening: string };

/** Accounts with live balances (opening balance + everything logged). */
export default function Accounts() {
  const c = useColors();
  const { data, reload } = useQuery(() => listAccounts());
  const [edit, setEdit] = useState<Edit | null>(null);
  if (!data) return <Loading />;
  const total = data.reduce((a, b) => a + b.balance, 0);

  async function save() {
    if (!edit?.name.trim()) { haptic.error(); return Alert.alert('Name?', 'e.g. HDFC 1234: put the last 4 digits in the name so bank SMS match it.'); }
    const opening = edit.opening.trim() ? toPaise(edit.opening.replace('-', '')) ?? 0 : 0;
    await saveAccount({ id: edit.id, name: edit.name.trim(), type: edit.type, opening_paise: edit.opening.trim().startsWith('-') ? -opening : opening });
    haptic.success();
    setEdit(null); reload();
  }
  const archive = async (id: string, name: string) => {
    haptic.heavy();
    const undo = await archiveAccount(id);
    setEdit(null); reload();
    toast(`Archived ${name}`, async () => { await undo(); reload(); });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Accounts' }} />
      <View style={{ gap: 2 }}>
        <T v="small">TOTAL</T>
        <T v="big" color={total < 0 ? c.danger : c.text}>{fmtINR(total)}</T>
      </View>
      <Card>
        {data.map((a, i) => (
          <RowItem key={a.id} icon={TYPES.find((t) => t.key === a.type)?.icon ?? 'business-outline'} title={a.name}
            sub={TYPES.find((t) => t.key === a.type)?.label} last={i === data.length - 1}
            right={<T v="h3" color={a.balance < 0 ? c.danger : c.text}>{fmtINR(a.balance)}</T>}
            onPress={() => setEdit({ id: a.id, name: a.name, type: a.type, opening: a.opening_paise ? String(a.opening_paise / 100) : '' })} />
        ))}
      </Card>
      <Row gap={10}>
        <Btn kind="secondary" title="Add account" icon="add" style={{ flex: 1 }} onPress={() => setEdit({ name: '', type: 'bank', opening: '' })} />
        <Btn kind="secondary" title="Transfer" icon="swap-horizontal" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/money/add', params: { kind: 'transfer' } })} />
      </Row>
      <T v="small">The balance is your opening balance plus everything logged here. If it drifts from the bank app, adjust the opening balance.</T>

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit account' : 'New account'} height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
        {edit && (
          <Card style={{ gap: 12 }}>
            <Input label="Name" value={edit.name} onChangeText={(name) => setEdit({ ...edit, name })} placeholder="e.g. HDFC 1234" />
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{TYPES.map((t) => <Tag key={t.key} label={t.label} selected={edit.type === t.key} onPress={() => setEdit({ ...edit, type: t.key })} />)}</Row>
            <Input label="Opening balance (₹)" value={edit.opening} onChangeText={(opening) => setEdit({ ...edit, opening })} keyboardType="numbers-and-punctuation" placeholder="Balance before you started logging" />
            <Btn title="Save" icon="checkmark" onPress={save} />
            {edit.id && data.length > 1 && (
              <Btn kind="ghost" title="Archive account" icon="archive-outline" onPress={() => archive(edit.id!, edit.name)} />
            )}
          </Card>
        )}
      </Sheet>
    </Screen>
  );
}
