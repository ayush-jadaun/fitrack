import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { deleteTxn, type TxnRow } from '@/database/repositories/money';
import { KIND_LABEL, fmtINR } from '@/features/money/money';
import { useColors } from '@/components/theme';
import { T } from '@/components/ui';
import { ActionSheet } from '@/components/nm/action-sheet';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const KIND_ICON = {
  expense: 'remove-circle-outline', income: 'add-circle-outline', transfer: 'swap-horizontal-outline',
  lend: 'arrow-up-circle-outline', borrow: 'arrow-down-circle-outline', settle_in: 'checkmark-circle-outline', settle_out: 'checkmark-done-circle-outline',
} as const;

const fmtDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** One transaction: icon, what/where, category · account · date, signed amount. Hold for actions. */
export const TxnItem = memo(function TxnItem({ t, onPress, onLongPress, showDate = true }: {
  t: TxnRow; onPress?: () => void; onLongPress?: () => void; showDate?: boolean;
}) {
  const c = useColors();
  const plus = t.kind === 'income' || t.kind === 'borrow' || t.kind === 'settle_in';
  const neutral = t.kind === 'transfer';
  const title = t.merchant || t.person_name || t.category_name || KIND_LABEL[t.kind];
  const sub = [
    t.kind === 'transfer' ? `${t.account_name ?? '?'} → ${t.to_account_name ?? '?'}` : t.kind === 'expense' || t.kind === 'income' ? t.category_name : `${KIND_LABEL[t.kind]}${t.person_name ? ` · ${t.person_name}` : ''}`,
    t.kind !== 'transfer' ? t.account_name : null,
    showDate ? fmtDay(t.day) : null,
  ].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={(t.category_icon as keyof typeof Ionicons.glyphMap) ?? KIND_ICON[t.kind]} size={17} color={plus ? c.good : neutral ? c.muted : c.text} />
      </View>
      <View style={{ flex: 1 }}>
        <T numberOfLines={1}>{title}</T>
        {sub ? <T v="small" numberOfLines={1}>{sub}</T> : null}
      </View>
      <T v="h3" color={plus ? c.good : neutral ? c.muted : c.text}>{`${plus ? '+' : neutral ? '' : '−'}${fmtINR(t.amount_paise)}`}</T>
    </Pressable>
  );
});

export const editTxn = (t: Pick<TxnRow, 'id'>) => router.push({ pathname: '/money/add', params: { id: t.id } });

/** Delete a transaction straight away and offer Undo. */
export async function removeTxn(t: Pick<TxnRow, 'id' | 'amount_paise' | 'merchant'>, after: () => void) {
  haptic.heavy();
  const undo = await deleteTxn(t.id);
  after();
  toast(`Deleted ${fmtINR(t.amount_paise)}${t.merchant ? ` · ${t.merchant}` : ''}`, async () => { await undo(); after(); });
}

/** Long-press menu for transaction rows: `open(t)` shows Edit / Delete (with Undo). Render `sheet` once. */
export function useTxnActions(after: () => void) {
  const [t, setT] = useState<TxnRow | null>(null);
  const open = (x: TxnRow) => { haptic.select(); setT(x); };
  const sheet = (
    <ActionSheet isOpen={!!t} onClose={() => setT(null)} title={t ? `${t.merchant || t.category_name || KIND_LABEL[t.kind]} · ${fmtINR(t.amount_paise)}` : undefined}
      actions={t ? [
        { label: 'Edit', onPress: () => editTxn(t) },
        { label: 'Delete', variant: 'destructive', onPress: () => removeTxn(t, after) },
      ] : []} />
  );
  return { open, sheet };
}
