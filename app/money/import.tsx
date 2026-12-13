import { useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { importRows, listAccounts, previewImport } from '@/database/repositories/money';
import { fmtINR } from '@/features/money/money';
import { guessMapping, parseCSV, rowsToTxns, type Mapping } from '@/features/money/parse';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Loading, Row, Screen, T } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { Alert } from '@/components/Dialog';
import { celebrate, haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const FIELDS: { key: keyof Mapping; label: string }[] = [
  { key: 'date', label: 'Date' }, { key: 'desc', label: 'Description' }, { key: 'debit', label: 'Debit / withdrawal' },
  { key: 'credit', label: 'Credit / deposit' }, { key: 'amount', label: 'Single amount' }, { key: 'type', label: 'Dr/Cr column' },
];

/**
 * Bank statement import (CSV). Answer first: how many new entries and what they add up to; the account picker
 * only when there's a choice, the column mapping behind "Wrong columns?". Rows you already logged are skipped.
 */
export default function Import() {
  const c = useColors();
  const { data: accounts } = useQuery(() => listAccounts());
  const [rows, setRows] = useState<string[][] | null>(null);
  const [header, setHeader] = useState(0);
  const [map, setMap] = useState<Mapping | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: preview } = useQuery(async () => (rows && map ? previewImport(rowsToTxns(rows, header, map)) : null), [rows, header, map]);

  async function pick() {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'], copyToCacheDirectory: true });
      if (r.canceled || !r.assets?.[0]) return;
      if (/\.pdf$/i.test(r.assets[0].name)) return Alert.alert('PDF not supported yet', 'Download the statement as CSV (or Excel → save as CSV) from net banking.');
      const parsed = parseCSV(await new File(r.assets[0].uri).text());
      const g = guessMapping(parsed);
      if (!g) { haptic.error(); return Alert.alert("Couldn't find the columns", 'This file has no date and amount columns that Kaizen recognises.'); }
      haptic.select();
      setRows(parsed); setHeader(g.header); setMap(g.map); setFixing(false); setAccount((a) => a ?? accounts?.[0]?.id ?? null);
    } catch {
      haptic.error();
      Alert.alert("Couldn't read that file", 'Save the statement as CSV and try again.');
    }
  }

  async function run() {
    if (!preview?.fresh.length || !account || busy) return;
    setBusy(true);
    try {
      const n = await importRows(preview.fresh, account);
      celebrate();
      toast(`Imported ${n} entr${n === 1 ? 'y' : 'ies'}${preview.dupes ? ` · ${preview.dupes} already logged, skipped` : ''}`);
      if (router.canGoBack()) router.back(); else router.replace('/money');
    } catch {
      haptic.error();
      setBusy(false);
      Alert.alert('Import failed', 'Nothing was imported. Try again.');
    }
  }

  if (!accounts) return <Loading />;
  const head = rows?.[header] ?? [];
  const spent = preview?.fresh.filter((r) => r.kind === 'expense').reduce((a, r) => a + r.amount_paise, 0) ?? 0;
  const income = preview?.fresh.filter((r) => r.kind === 'income').reduce((a, r) => a + r.amount_paise, 0) ?? 0;

  if (!rows) {
    return (
      <Screen footer={<Btn title="Choose CSV file" icon="document-text-outline" onPress={pick} style={{ flex: 1 }} />}>
        <Stack.Screen options={{ title: 'Import statement' }} />
        <T v="h2">Bank statement (CSV)</T>
        <T v="muted">In net banking, download the account statement as CSV (or Excel, then save as CSV). Entries you already logged by hand or from SMS are skipped.</T>
        <T v="small">PDF statements aren’t supported yet.</T>
      </Screen>
    );
  }

  return (
    <Screen footer={
      <Btn title={busy ? 'Importing…' : preview?.fresh.length ? `Import ${preview.fresh.length}` : 'Nothing new to import'} icon="cloud-download-outline"
        disabled={busy || !preview?.fresh.length || !account} onPress={run} style={{ flex: 1 }} />
    }>
      <Stack.Screen options={{ title: 'Import statement' }} />
      {/* the answer: what this file adds */}
      {!preview ? <Loading cards={1} /> : (
        <View style={{ gap: 2 }}>
          <T v="small">NEW ENTRIES</T>
          <T v="big">{`${preview.fresh.length}`}</T>
          <T v="small">{[`${fmtINR(spent)} spent`, income ? `${fmtINR(income)} came in` : null, preview.dupes ? `${preview.dupes} already logged (skipped)` : null].filter(Boolean).join(' · ')}</T>
        </View>
      )}

      {preview && preview.fresh.length > 0 && (
        <Card style={{ gap: 6 }}>
          {preview.fresh.slice(0, 5).map((r, i) => (
            <Row key={i} style={{ justifyContent: 'space-between' }}>
              <T v="small" numberOfLines={1} style={{ flex: 1 }}>{`${r.day.slice(5)}  ${r.desc}`}</T>
              <T v="small" color={r.kind === 'income' ? c.good : c.text}>{`${r.kind === 'income' ? '+' : '−'}${fmtINR(r.amount_paise)}`}</T>
            </Row>
          ))}
          {preview.fresh.length > 5 && <T v="small">{`+ ${preview.fresh.length - 5} more`}</T>}
        </Card>
      )}

      {accounts.length > 1 && (
        <View style={{ gap: 8 }}>
          <T v="small">INTO ACCOUNT</T>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>{accounts.map((a) => <Tag key={a.id} label={a.name} selected={account === a.id} onPress={() => setAccount(a.id)} />)}</Row>
        </View>
      )}

      <Card style={{ gap: 8 }}>
        {FIELDS.filter((f) => map && map[f.key] >= 0).map((f) => (
          <Row key={f.key} style={{ justifyContent: 'space-between' }}>
            <T v="small">{f.label}</T>
            <T v="small" color={c.text} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>{head[map![f.key]]}</T>
          </Row>
        ))}
        <Btn small kind="ghost" title={fixing ? 'Done' : 'Wrong columns?'} onPress={() => { haptic.select(); setFixing(!fixing); }} />
        {fixing && map && FIELDS.map((f) => (
          <View key={f.key} style={{ gap: 6 }}>
            <T v="small">{f.label.toUpperCase()}</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <Tag label="None" size="sm" selected={map[f.key] < 0} onPress={() => setMap({ ...map, [f.key]: -1 })} />
              {head.map((h, i) => <Tag key={i} label={h || `Column ${i + 1}`} size="sm" selected={map[f.key] === i} onPress={() => setMap({ ...map, [f.key]: i })} />)}
            </Row>
          </View>
        ))}
      </Card>
      <Btn kind="ghost" small title="Choose another file" onPress={pick} />
    </Screen>
  );
}
