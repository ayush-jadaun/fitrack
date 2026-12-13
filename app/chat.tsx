import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chatReply, type ChatMsg } from '@/services/ai';
import { useColors } from '@/components/theme';
import { Glass, Icon, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

/** Incognito chat: the conversation lives only in this screen's memory and is gone when you leave. */
export default function Chat() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const list = useRef<FlatList<ChatMsg>>(null);

  const send = async () => {
    const q = text.trim();
    if (!q || busy) return;
    const next: ChatMsg[] = [...msgs, { role: 'user', content: q }];
    setMsgs(next);
    setText('');
    setErr('');
    setBusy(true);
    haptic.tap();
    try {
      const reply = await chatReply(next);
      setMsgs([...next, { role: 'assistant', content: reply }]);
    } catch (e) {
      haptic.error();
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen options={{
        title: 'Incognito chat',
        headerRight: () => msgs.length ? (
          <Pressable onPress={() => { const prev = msgs; setMsgs([]); setErr(''); toast('Chat cleared', () => setMsgs(prev)); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear chat">
            <Icon name="trash-outline" color={c.muted} />
          </Pressable>
        ) : null,
      }} />
      <FlatList
        ref={list}
        data={msgs}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 }}>
            <Icon name="eye-off-outline" size={36} color={c.accent} />
            <T v="h3">Incognito</T>
            <T v="muted" style={{ textAlign: 'center' }}>{"Nothing is saved. Leave this screen and it's gone."}</T>
          </View>
        }
        renderItem={({ item }) => {
          const mine = item.role === 'user';
          return (
            <View style={{
              alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', padding: 12, borderRadius: 16,
              backgroundColor: mine ? c.accent : c.surface, borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4,
            }}>
              <T color={mine ? c.accentText : c.text}>{item.content}</T>
            </View>
          );
        }}
        ListFooterComponent={
          <>
            {busy ? <ActivityIndicator color={c.accent} style={{ alignSelf: 'flex-start', marginTop: 8 }} /> : null}
            {err ? <T v="small" color={c.danger} style={{ marginTop: 8 }}>{err}</T> : null}
          </>
        }
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: c.line, overflow: 'hidden' }}>
        <Glass />
        <TextInput value={text} onChangeText={setText} placeholder="Ask anything…" placeholderTextColor={c.muted} multiline
          style={{ flex: 1, color: c.text, backgroundColor: c.surface, borderRadius: 20, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, maxHeight: 140, fontSize: 16 }} />
        <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send"
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: text.trim() && !busy ? c.accent : c.surface2 }}>
          <Icon name="arrow-up" color={text.trim() && !busy ? c.accentText : c.muted} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
