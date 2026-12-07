import { useEffect, useState } from 'react';
import { Alert } from '@/components/Dialog';
import { disableSync, enableSync, syncNow, syncStatus } from '@/services/sync';
import { useSettings } from '@/hooks/useSettings';
import { Btn, Input, Item, Section, T } from './ui';

type Status = Awaited<ReturnType<typeof syncStatus>>;

/** Opt-in sync to the user's own Supabase project. Off by default; the app never needs it. */
export function SyncSection() {
  const [st, setSt] = useState<Status | null>(null);
  // prefilled from .env.local (publishable key only; never put the secret key in the app)
  const [url, setUrl] = useState(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
  const [key, setKey] = useState(process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => syncStatus().then((s) => { setSt(s); if (s.cfg) { setUrl(s.cfg.url); setKey(s.cfg.anonKey); } }).catch(() => {});
  useEffect(() => { refresh(); }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const r = await fn();
      await useSettings.getState().load();
      if (typeof r === 'string' && r !== 'off') Alert.alert('Synced', r);
    } catch (e) {
      Alert.alert('Sync', e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); refresh(); }
  };

  return (
    <Section title="Cloud sync (your Supabase, optional)">
      {st?.enabled ? (<>
        <Item icon="cloud-done-outline" title={`Syncing as ${st.email ?? 'unknown'}`}
          sub={`${st.pending} change(s) pending · last sync ${st.lastSync ? new Date(st.lastSync).toLocaleString() : 'never'}`} />
        <Btn title={busy ? 'Syncing…' : 'Sync now'} icon="sync" onPress={() => run(syncNow)} disabled={busy} />
        <Btn title="Turn off sync" kind="ghost" icon="cloud-offline-outline" onPress={() => run(() => disableSync())} disabled={busy} />
        <T v="small">Deletes sync too: deleting data here deletes it from the cloud. Progress photos stay on-device.</T>
      </>) : (<>
        <T v="small">Free Supabase project → run supabase/schema.sql in its SQL editor → paste the Project URL and anon/publishable key here. Data is protected by row-level security; only your account can read it.</T>
        <Input label="Project URL" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://xxxx.supabase.co" />
        <Input label="Anon / publishable key" value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} />
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Input label="Password" value={pw} onChangeText={setPw} secureTextEntry />
        <Btn title={busy ? 'Connecting…' : 'Enable sync'} icon="cloud-upload-outline" disabled={busy || !url || !key || !email || pw.length < 6}
          onPress={() => run(() => enableSync({ url: url.trim().replace(/\/$/, ''), anonKey: key.trim() }, email.trim(), pw))} />
      </>)}
    </Section>
  );
}
