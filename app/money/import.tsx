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
import { celebrate } from '@/components/motion';

const FIELDS: { key: keyof Mapping; label: string }[] = [
  { key: 'date', label: 'Date' }, { key: 'desc', label: 'Description' }, { key: 'debit', label: 'Debit / withdrawal' },
  { key: 'credit', label: 'Credit / deposit' }, { key: 'amount', label: 'Single amount' }, { key: 'type', label: 'Dr/Cr column' },
];

/** Bank statement import (CSV). Skips rows you already logged (same day, direction and amount). */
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
    const r = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    if (/\.pdf$/i.test(r.assets[0].name)) return Alert.alert('PDF not supported yet', 'Download the statement as CSV (or Excel → save as CSV) from net banking.');
    const parsed = parseCSV(await new File(r.assets[0].uri).text());
    const g = guessMapping(parsed);
    if (!g) return Alert.alert("Couldn't find the columns", 'This file has no date and amount columns that Kaizen recognises.');
    setRows(parsed); setHeader(g.header); setMap(g.map); setAccount(accounts?.[0]?.id ?? null);
  }

  async function run() {
    if (!preview?.fresh.length || !account) return;
    setBusy(true);
    const n = await importRows(preview.fresh, account);
    celebrate();
    Alert.alert(`Imported ${n}`, preview.dupes ? `${preview.dupes} already logged, skipped.` : undefined, [{ text: 'OK', onPress: () => router.back() }]);
  }

  if (!accounts) return <Loading />;
  const head = rows?.[header] ?? [];
  const spent = preview?.fresh.filter((r) => r.kind === 'expense').reduce((a, r) => a + r.amount_paise, 0) ?? 0;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Import statement' }} />
      {!rows ? (
        <Card style={{ gap: 12 }}>
          <T v="h3">Bank statement (CSV)</T>
          <T v="small">In net banking, download your account statement as CSV (or Excel, then save as CSV), and pick it here. Entries you already logged by hand or from SMS are skipped.</T>
          <T v="small" color={c.muted}>PDF statements aren’t supported yet.</T>
          <Btn title="Choose file" icon="document-text-outline" onPress={pick} />
        </Card>
      ) : (
        <>
          <Card style={{ gap: 8 }}>
            {FIELDS.filter((f) => map && map[f.key] >= 0).map((f) => (
              <Row key={f.key} style={{ justifyContent: 'space-between' }}><T v="small">{f.label}</T><T v="small" color={c.text}>{head[map![f.key]]}</T></Row>
            ))}
            <Btn small kind="ghost" title={fixing ? 'Done' : 'Wrong columns?'} onPress={() => setFixing(!fixing)} />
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
          <Card style={{ gap: 8 }}>
            <T v="small">INTO ACCOUNT</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>{accounts.map((a) => <Tag key={a.id} label={a.name} selected={account === a.id} onPress={() => setAccount(a.id)} />)}</Row>
          </Card>
          {!preview ? <Loading cards={1} /> : (
            <Card style={{ gap: 6 }}>
              <T v="h3">{`${preview.fresh.length} new entries`}</T>
              <T v="small">{`${fmtINR(spent)} spent${preview.dupes ? ` · ${preview.dupes} already logged (skipped)` : ''}`}</T>
              {preview.fresh.slice(0, 5).map((r, i) => (
                <Row key={i} style={{ justifyContent: 'space-between' }}>
                  <T v="small" numberOfLines={1} style={{ flex: 1 }}>{`${r.day.slice(5)}  ${r.desc}`}</T>
                  <T v="small" color={r.kind === 'income' ? c.good : c.text}>{`${r.kind === 'income' ? '+' : '−'}${fmtINR(r.amount_paise)}`}</T>
                </Row>
              ))}
            </Card>
          )}
          <Btn title={busy ? 'Importing…' : 'Import'} icon="cloud-download-outline" disabled={busy || !preview?.fresh.length || !account} onPress={run} />
          <Btn kind="ghost" title="Choose another file" onPress={pick} />
        </>
      )}
    </Screen>
  );
}
