import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_CFG, enableSync } from '@/services/sync';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Input, T } from '@/components/ui';
import { haptic } from '@/components/motion';

/** First screen on a fresh install: sign in to pull everything from the cloud, or start setup as a new user. */
export default function Login() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const login = async () => {
    setBusy(true);
    setErr('');
    try {
      // pullOnly: this device is blank, so its defaults must not overwrite the account's data
      await enableSync(DEFAULT_CFG!, email.trim(), pw, { pullOnly: true });
      await useSettings.getState().load();
      haptic.success();
      router.replace(useSettings.getState().onboarded ? '/' : '/onboarding');
    } catch (e) {
      haptic.error();
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, gap: 14 }}
        keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', marginBottom: 12 }}>
          <T style={{ fontSize: 72, fontWeight: '800', color: c.accent }}>改</T>
          <T v="h1">Kaizen</T>
          <T v="muted">Log in to bring your data to this phone.</T>
        </View>
        <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="next" />
        <Input label="Password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="password" textContentType="password"
          returnKeyType="go" onSubmitEditing={() => { if (!busy && email.trim() && pw.length >= 6) login(); }} />
        {err ? <T v="small" color={c.danger}>{err}</T> : null}
        <Btn title={busy ? 'Logging in…' : 'Log in'} icon="log-in-outline" onPress={login} disabled={busy || !email.trim() || pw.length < 6} />
        <Btn title="I'm new here" kind="ghost" icon="sparkles-outline" onPress={() => router.replace('/onboarding')} disabled={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
