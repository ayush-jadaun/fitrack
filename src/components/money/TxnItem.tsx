import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { TxnRow } from '@/database/repositories/money';
import { KIND_LABEL, fmtINR } from '@/features/money/money';
import { useColors } from '@/components/theme';
import { T } from '@/components/ui';

const KIND_ICON = {
  expense: 'remove-circle-outline', income: 'add-circle-outline', transfer: 'swap-horizontal-outline',
  lend: 'arrow-up-circle-outline', borrow: 'arrow-down-circle-outline', settle_in: 'checkmark-circle-outline', settle_out: 'checkmark-done-circle-outline',
} as const;

const fmtDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** One transaction: icon, what/where, category · account · date, signed amount. */
export function TxnItem({ t, onPress, showDate = true }: { t: TxnRow; onPress?: () => void; showDate?: boolean }) {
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
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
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
}
