// Orbi chat, split into small pieces. Each reads only the store slice it shows, so a streamed word re-renders
// the message list, not the header or the composer. Layout, top to bottom:
//   header (title + laptop status, screen view, "…" menu) · notices (only when something needs attention)
//   messages (newest at the bottom, grouped by sender) · activity bar (only while Orbi works) · composer (+ tray)
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { Ionicons } from '@expo/vector-icons';
import { AGENT_LABEL, fileKind, openAsks, useDw, type Link, type Msg } from '@/features/dreamwalker/store';
import { fmtSize, runEdges } from '@/features/dreamwalker/protocol';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { AskBanner, Bubble, DwButton, IconBtn, Orb } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Same quick commands as the PWA.
export const QUICK = ['Open Docker Desktop', 'Send me the newest file in my Downloads', 'What’s open on my laptop?', 'Take a screenshot and send it to me', 'Lock my laptop'];

type Row = { m: Msg; first: boolean; last: boolean };

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// ── Header ─────────────────────────────────────────────────────────────────────────────────────────────
// A constant: the title and buttons read the store themselves, so the options object never changes and
// setOptions runs once.
export const CHAT_OPTIONS = {
  ...dwHeader,
  headerTitle: () => <ChatTitle />,
  headerRight: () => <HeaderActions />,
};

const LINK_LINE: Record<Link, { text: string; color: string }> = {
  online: { text: 'Laptop online', color: dw.acc },
  connecting: { text: 'Connecting…', color: dw.tx3 },
  restoring: { text: 'Starting…', color: dw.tx3 },
  offline: { text: 'No connection, retrying…', color: dw.err },
  'laptop-offline': { text: 'Laptop offline', color: dw.err },
  unpaired: { text: 'Not paired', color: dw.err },
  'bad-code': { text: 'Pairing code refused', color: dw.err },
};

function ChatTitle() {
  const { link, demo } = useDw(useShallow((s) => ({ link: s.link, demo: !!s.pairing?.demo })));
  const l = LINK_LINE[link];
  return (
    <View style={{ alignItems: 'center' }} accessibilityRole="header">
      <Text style={{ color: dw.tx, fontSize: 17, fontWeight: '700' }}>{demo ? 'Orbi · demo' : 'Orbi'}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: l.color }} />
        <Text style={{ color: dw.tx2, fontSize: 12 }}>{l.text}</Text>
      </View>
    </View>
  );
}

function HeaderActions() {
  const online = useDw((s) => s.link === 'online');
  return (
    <View style={{ flexDirection: 'row', gap: 20 }}>
      <HeaderIcon name="desktop-outline" label="See and control the laptop screen" disabled={!online} onPress={() => router.push('/dreamwalker/screen')} />
      <HeaderIcon name="ellipsis-horizontal" label="More options" onPress={moreMenu} />
    </View>
  );
}

function moreMenu() {
  const { pairing, voiceOut, setVoiceOut, forget } = useDw.getState();
  Alert.alert(pairing?.demo ? 'Demo laptop' : 'Paired laptop', pairing?.demo ? 'Nothing leaves this phone.' : pairing?.relay, [
    { text: voiceOut ? 'Stop reading replies aloud' : 'Read replies aloud', onPress: () => setVoiceOut(!voiceOut) },
    { text: 'Forget this laptop', style: 'destructive', onPress: () => void forget() },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

function HeaderIcon({ name, label, onPress, disabled }: { name: IconName; label: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={name} size={22} color={disabled ? dw.line2 : dw.tx} />
    </Pressable>
  );
}

// ── Notices: nothing at all when everything is fine ────────────────────────────────────────────────────
export function Notices() {
  const { asks, link, caution } = useDw(useShallow((s) => ({ asks: s.asks, link: s.link, caution: s.caution })));
  const open = openAsks(asks);
  const lines: { icon: IconName; color: string; text: string }[] = [];
  if (link === 'laptop-offline') lines.push({ icon: 'moon-outline', color: dw.err, text: 'Laptop offline: asleep, no internet, or Orbi is closed.' });
  if (link === 'offline') lines.push({ icon: 'cloud-offline-outline', color: dw.err, text: 'No connection to the relay. Retrying…' });
  if (caution) lines.push({ icon: 'shield-half-outline', color: dw.att, text: 'Extra confirmations on: Orbi read outside content.' });
  if (!open.length && !lines.length) return null;
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 6 }}>
      <AskBanner asks={open} onPress={() => router.push({ pathname: '/dreamwalker/confirm', params: { id: open.at(-1)!.id } })} />
      {lines.map((l) => (
        <View key={l.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <Ionicons name={l.icon} size={15} color={l.color} />
          <Text style={{ color: l.color, fontSize: 13, flex: 1 }} numberOfLines={2}>{l.text}</Text>
        </View>
      ))}
    </View>
  );
}

// ── Messages ───────────────────────────────────────────────────────────────────────────────────────────
// Inverted list: it stays pinned to the newest message without scroll-to-end calls, and doesn't yank you
// back down while you read older messages during a streamed reply.
export function MessageList() {
  const messages = useDw((s) => s.messages);
  const list = useRef<FlatList<Row>>(null);
  const [away, setAway] = useState(false);
  const rows = useMemo(() => {
    const edges = runEdges(messages);
    return messages.map((m, i): Row => ({ m, ...edges[i] })).reverse();
  }, [messages]);

  if (!messages.length) return <EmptyChat />;
  return (
    <View style={{ flex: 1 }}>
      <FlatList inverted ref={list} data={rows} keyExtractor={(r) => r.m.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 12 }}
        keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
        onScroll={(e) => setAway(e.nativeEvent.contentOffset.y > 240)} scrollEventThrottle={100}
        renderItem={({ item: { m, first, last } }) => (
          <View style={{ marginTop: first ? 14 : 3 }}>
            {m.from === 'file' && m.file ? <FileBubble file={m.file} /> : <Bubble m={m} tail={last} />}
            {last && (m.from === 'you' || m.from === 'orbi') && (
              <Text style={{ color: dw.tx3, fontSize: 11, marginTop: 3, alignSelf: m.from === 'you' ? 'flex-end' : 'flex-start' }}>{time(m.at)}</Text>
            )}
          </View>
        )} />
      {away && (
        <Pressable onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })} accessibilityRole="button" accessibilityLabel="Jump to the latest message"
          style={{ position: 'absolute', right: 14, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: dw.surf2, borderWidth: 1, borderColor: dw.line2 }}>
          <Ionicons name="arrow-down" size={14} color={dw.tx} />
          <Text style={{ color: dw.tx, fontSize: 12, fontWeight: '600' }}>Latest</Text>
        </Pressable>
      )}
    </View>
  );
}

// ── Files Orbi sends ───────────────────────────────────────────────────────────────────────────────────
// Images load inline (tap: full screen); PDFs and text open in the in-app viewer; anything else goes to the
// share sheet. Downloads are cached by relay id, so the same file is fetched once.
type ChatFile = NonNullable<Msg['file']>;
const openViewer = (f: ChatFile) => router.push({ pathname: '/dreamwalker/file', params: { url: f.url, name: f.name, size: String(f.size ?? '') } });

function FileBubble({ file }: { file: ChatFile }) {
  const kind = fileKind(file.name);
  if (kind === 'image') return <ImageBubble file={file} />;
  const viewable = kind === 'pdf' || kind === 'text';
  return (
    <Pressable onPress={() => { haptic.tap(); if (viewable) openViewer(file); else void useDw.getState().shareFile(file); }}
      accessibilityRole="button" accessibilityLabel={`${viewable ? 'View' : 'Save or share'} ${file.name}`}
      style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: dw.acc, backgroundColor: pressed ? dw.surf2 : dw.accWash, maxWidth: '85%' })}>
      <Ionicons name={kind === 'pdf' ? 'document-text' : kind === 'text' ? 'reader' : 'document-attach'} size={20} color={dw.acc} />
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: dw.acc, fontWeight: '700' }} numberOfLines={1}>{file.name}</Text>
        <Text style={{ color: dw.tx3, fontSize: 12 }}>{[fmtSize(file.size), viewable ? 'tap to view' : 'tap to save or share'].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

function ImageBubble({ file }: { file: ChatFile }) {
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ratio, setRatio] = useState(4 / 3);
  useEffect(() => {
    let live = true;
    useDw.getState().fetchFile(file).then((u) => { if (live) setUri(u); }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [file]);
  return (
    <Pressable onPress={() => { if (uri) { haptic.tap(); openViewer(file); } }} disabled={!uri} accessibilityRole="imagebutton" accessibilityLabel={`${file.name}, tap to view full screen`}
      style={{ alignSelf: 'flex-start', width: '72%', aspectRatio: Math.min(Math.max(ratio, 0.6), 2), borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: dw.line2, backgroundColor: dw.surf, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150}
          onLoad={(e) => { const { width, height } = e.source; if (width && height) setRatio(width / height); }} />
      ) : error ? (
        <View style={{ alignItems: 'center', gap: 6, padding: 12 }}>
          <Ionicons name="image-outline" size={22} color={dw.err} />
          <Text style={{ color: dw.err, fontSize: 12, textAlign: 'center' }}>{error}</Text>
        </View>
      ) : <ActivityIndicator color={dw.acc} />}
    </Pressable>
  );
}

function EmptyChat() {
  const online = useDw((s) => s.link === 'online');
  const send = useDw((s) => s.send);
  return (
    <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 18 }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Orb agent="idle" size={56} />
        <Text style={{ color: dw.tx, fontSize: 20, fontWeight: '700' }}>What should Orbi do?</Text>
        <Text style={{ color: dw.tx2, fontSize: 14, textAlign: 'center' }}>It works on your laptop. Anything risky asks you first, here or on the laptop.</Text>
      </View>
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: dw.line, overflow: 'hidden' }}>
        {QUICK.map((t, i) => (
          <Pressable key={t} disabled={!online} onPress={() => { haptic.tap(); send(t); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13, backgroundColor: pressed ? dw.surf2 : dw.surf, borderTopWidth: i ? 1 : 0, borderTopColor: dw.line, opacity: online ? 1 : 0.4 })}>
            <Text style={{ color: dw.tx, fontSize: 15, flex: 1 }}>{t}</Text>
            <Ionicons name="arrow-up-circle-outline" size={18} color={dw.tx3} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ── Activity bar: only while Orbi is working, next to the thumb ────────────────────────────────────────
export function ActivityBar() {
  const { agent, label } = useDw(useShallow((s) => ({ agent: s.agent, label: s.label })));
  const stop = useDw((s) => s.stop);
  if (agent === 'idle') return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 6, borderTopWidth: 1, borderTopColor: dw.line }}>
      <Orb agent={agent} size={22} />
      <Text style={{ color: dw.tx2, fontSize: 13, flex: 1 }} numberOfLines={1} accessibilityLiveRegion="polite">{label || AGENT_LABEL[agent]}</Text>
      <DwButton title="Stop" kind="danger" icon="stop" onPress={() => { haptic.tap(); stop(); }} style={{ minHeight: 32, paddingHorizontal: 12 }} />
    </View>
  );
}

// ── Composer: + (file and quick commands) · text · mic or send ─────────────────────────────────────────
export function Composer({ keyboardOpen }: { keyboardOpen: boolean }) {
  const insets = useSafeAreaInsets();
  const { online, uploading, hasMessages } = useDw(useShallow((s) => ({ online: s.link === 'online', uploading: s.uploading, hasMessages: s.messages.length > 0 })));
  const { send, sendFile } = useDw(useShallow((s) => ({ send: s.send, sendFile: s.sendFile })));
  const [text, setText] = useState('');
  const [tray, setTray] = useState(false);
  const submit = (t = text) => { if (!t.trim() || !online) return; haptic.tap(); send(t); setText(''); setTray(false); };

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: dw.line, backgroundColor: dw.bg }}>
      {tray && (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, gap: 2 }}>
          <TrayRow icon={uploading ? 'hourglass-outline' : 'document-attach-outline'} text={uploading ? 'Sending a file…' : 'Send a file to the laptop’s Downloads'}
            disabled={!online || uploading} onPress={() => { setTray(false); void sendFile(); }} />
          {hasMessages && QUICK.map((t) => <TrayRow key={t} icon="flash-outline" text={t} disabled={!online} onPress={() => submit(t)} />)}
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: keyboardOpen ? 8 : Math.max(10, insets.bottom) }}>
        <IconBtn name={tray ? 'close' : 'add'} label={tray ? 'Close the menu' : 'Send a file or a quick command'} onPress={() => { haptic.select(); setTray(!tray); }} />
        <TextInput value={text} onChangeText={setText} placeholder={online ? 'Tell Orbi…' : 'Waiting for the laptop…'} placeholderTextColor={dw.tx3}
          editable={online} multiline submitBehavior="submit" onSubmitEditing={() => submit()} returnKeyType="send" enterKeyHint="send" accessibilityLabel="Message to Orbi"
          style={{ flex: 1, maxHeight: 120, minHeight: 44, color: dw.tx, fontSize: 15, backgroundColor: dw.surf, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, borderWidth: 1, borderColor: dw.line }} />
        {text.trim()
          ? <IconBtn name="arrow-up" label="Send" onPress={() => submit()} disabled={!online} filled />
          : <IconBtn name="mic" label="Voice mode" onPress={() => router.push('/dreamwalker/voice')} disabled={!online} />}
      </View>
    </View>
  );
}

function TrayRow({ icon, text, onPress, disabled }: { icon: IconName; text: string; onPress(): void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 11, borderRadius: 12, backgroundColor: pressed ? dw.surf2 : 'transparent', opacity: disabled ? 0.4 : 1 })}>
      <Ionicons name={icon} size={18} color={dw.acc} />
      <Text style={{ color: dw.tx, fontSize: 15, flex: 1 }} numberOfLines={1}>{text}</Text>
    </Pressable>
  );
}
