import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Redirect, Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AGENT_LABEL, openAsks, useDw } from '@/features/dreamwalker/store';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { AskBanner, Bubble, DwButton, IconBtn, Orb, StatusDot } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';

// Same quick commands as the PWA.
const QUICK = ['Open Docker Desktop', 'Send me the newest file in my Downloads', 'What’s open on my laptop?', 'Take a screenshot and send it to me', 'Lock my laptop'];

/** Chat with Orbi: presence, pending confirmations, the conversation (streamed replies, files, notes), composer. */
export default function DreamwalkerChat() {
  const insets = useSafeAreaInsets();
  const s = useDw();
  const [text, setText] = useState('');
  const list = useRef<FlatList>(null);
  const asks = openAsks(s.asks);
  const newest = asks.at(-1)?.id;
  const shown = useRef<string | undefined>(undefined);

  const restore = useDw((x) => x.restore);
  useEffect(() => { void restore(); }, [restore]);

  // A new question opens the full prompt once; the banner stays as the reminder after that.
  useEffect(() => {
    if (!newest || shown.current === newest) return;
    shown.current = newest;
    haptic.heavy();
    router.push({ pathname: '/dreamwalker/confirm', params: { id: newest } });
  }, [newest]);

  if (s.link === 'restoring') return <View style={{ flex: 1, backgroundColor: dw.bg, justifyContent: 'center' }}><ActivityIndicator color={dw.acc} /></View>;
  if (s.link === 'unpaired' || s.link === 'bad-code') return <Redirect href="/dreamwalker/pair" />;

  const online = s.link === 'online';
  const busy = s.agent !== 'idle';
  const submit = (t = text) => { if (!t.trim() || !online) return; haptic.tap(); s.send(t); setText(''); };
  const menu = () => Alert.alert(s.pairing?.demo ? 'Demo laptop' : 'Paired laptop', s.pairing?.demo ? 'Nothing leaves this phone.' : s.pairing?.relay, [
    { text: 'Forget this laptop', style: 'destructive', onPress: () => void s.forget() },
    { text: 'Cancel', style: 'cancel' },
  ]);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: dw.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <Stack.Screen options={{
        ...dwHeader, title: s.pairing?.demo ? 'Orbi (demo)' : 'Orbi',
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 18 }}>
            <HeaderIcon name={s.voiceOut ? 'volume-high' : 'volume-mute'} label={s.voiceOut ? 'Stop reading replies aloud' : 'Read replies aloud'} onPress={() => s.setVoiceOut(!s.voiceOut)} />
            <HeaderIcon name="desktop-outline" label="See and control the laptop screen" disabled={!online} onPress={() => router.push('/dreamwalker/screen')} />
            <HeaderIcon name="ellipsis-horizontal" label="Laptop options" onPress={menu} />
          </View>
        ),
      }} />

      <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10, borderBottomWidth: 1, borderBottomColor: dw.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Orb agent={s.agent} size={44} needsYou={s.needsYou || asks.length > 0} caution={s.caution} />
          <View style={{ flex: 1, gap: 2 }}>
            <StatusDot link={s.link} />
            <Text style={{ color: dw.tx, fontSize: 15, fontWeight: '600' }} numberOfLines={2} accessibilityLiveRegion="polite">
              {s.label || AGENT_LABEL[s.agent]}
            </Text>
          </View>
          {busy && <DwButton title="Stop" kind="danger" onPress={() => { haptic.tap(); s.stop(); }} style={{ minHeight: 36, paddingHorizontal: 14 }} />}
        </View>
        {s.caution && <Text style={{ color: dw.att, fontSize: 12 }}>Extra confirmations are on: Orbi read outside content.</Text>}
        {s.link === 'laptop-offline' && <Text style={{ color: dw.err, fontSize: 13 }}>Your laptop is offline: asleep, no internet, or Orbi is closed. Messages wait until it’s back.</Text>}
        <AskBanner asks={asks} onPress={() => router.push({ pathname: '/dreamwalker/confirm', params: { id: newest } })} />
      </View>

      <FlatList ref={list} data={s.messages} keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Bubble m={item} onOpenFile={s.openFile} opening={s.opening === item.id} />}
        contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        keyboardDismissMode="interactive"
        ListEmptyComponent={
          <View style={{ flex: 1, justifyContent: 'flex-end' }}>
            <Text style={{ color: dw.tx2, fontSize: 14 }}>Tell Orbi what to do on your laptop. Risky actions always ask you first, here or on the laptop.</Text>
          </View>
        } />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
        {QUICK.map((t) => (
          <Pressable key={t} disabled={!online} onPress={() => submit(t)} accessibilityRole="button"
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: dw.line2, backgroundColor: dw.surf, opacity: online ? 1 : 0.4 }}>
            <Text style={{ color: dw.tx, fontSize: 13 }}>{t}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(10, insets.bottom), borderTopWidth: 1, borderTopColor: dw.line }}>
        <IconBtn name={s.uploading ? 'hourglass-outline' : 'attach'} label="Send a file to the laptop's Downloads" onPress={() => void s.sendFile()} disabled={!online || s.uploading} />
        <TextInput value={text} onChangeText={setText} placeholder={online ? 'Tell Orbi…' : 'Waiting for the laptop…'} placeholderTextColor={dw.tx3}
          editable={online} multiline submitBehavior="submit" onSubmitEditing={() => submit()} returnKeyType="send" enterKeyHint="send" accessibilityLabel="Message to Orbi"
          style={{ flex: 1, maxHeight: 120, minHeight: 44, color: dw.tx, fontSize: 15, backgroundColor: dw.surf, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderWidth: 1, borderColor: dw.line }} />
        {text.trim()
          ? <IconBtn name="arrow-up" label="Send" onPress={() => submit()} disabled={!online} filled />
          : <IconBtn name="mic" label="Voice mode" onPress={() => router.push('/dreamwalker/voice')} disabled={!online} />}
      </View>
    </KeyboardAvoidingView>
  );
}

function HeaderIcon({ name, label, onPress, disabled }: { name: ComponentProps<typeof Ionicons>['name']; label: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={name} size={22} color={disabled ? dw.line2 : dw.tx} />
    </Pressable>
  );
}
