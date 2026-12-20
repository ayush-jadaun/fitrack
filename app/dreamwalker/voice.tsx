import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AGENT_LABEL, openAsks, useDw } from '@/features/dreamwalker/store';
import { useHoldToTalk } from '@/features/dreamwalker/useHoldToTalk';
import { canPlayPcm } from '@/features/dreamwalker/voicePlayer';
import { dw } from '@/features/dreamwalker/theme';
import { useMountLog } from '@/features/dreamwalker/debug';
import { DwButton, IconBtn, Orb } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';

/**
 * Voice mode: hold to talk, release to send (on-device speech recognition, sent as a text command like the PWA);
 * Orbi answers in its own voice (PCM from the laptop) or, failing that, the system voice.
 * Builds without the speech module fall back to the keyboard's dictation key.
 */
// Presentation (fullScreenModal, fade) is set where the route is registered (app/_layout.tsx), not here.
const OPTIONS = { headerShown: false };

export default function DreamwalkerVoice() {
  const insets = useSafeAreaInsets();
  const s = useDw();
  const online = s.link === 'online';
  const asks = openAsks(s.asks);
  const talk = useHoldToTalk((said) => { haptic.tap(); useDw.getState().send(said); }, () => useDw.getState().hush());
  const lastYou = [...s.messages].reverse().find((m) => m.from === 'you');
  const lastOrbi = [...s.messages].reverse().find((m) => m.from === 'orbi');
  const listening = talk.state === 'listening' || talk.state === 'starting';
  const typed = talk.state === 'unavailable' || talk.state === 'denied';
  useMountLog('voice');

  // Replies are spoken while voice mode is open; the chat's own setting comes back on the way out.
  useEffect(() => {
    const before = useDw.getState().voiceOut;
    useDw.getState().setVoiceOut(true);
    return () => useDw.getState().setVoiceOut(before);
  }, []);

  const busy = s.agent === 'speaking' || s.agent === 'thinking' || s.agent === 'acting';
  const status = asks.length ? 'Orbi needs your OK'
    : listening ? (talk.state === 'starting' ? 'Starting…' : 'Listening… let go to send')
    : s.label || AGENT_LABEL[s.agent];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: dw.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={OPTIONS} />
      <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: Math.max(16, insets.bottom), paddingHorizontal: 20 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close voice mode">
            <Ionicons name="close" size={26} color={dw.tx} />
          </Pressable>
          <Text style={{ color: dw.tx3, fontSize: 13 }}>
            {!online ? 'Laptop offline' : canPlayPcm() ? 'Orbi answers out loud' : 'Replies read aloud'}
          </Text>
          <View style={{ width: 26 }} />
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 }}>
          <Orb agent={listening ? 'listening' : s.agent} size={140} needsYou={s.needsYou || asks.length > 0} caution={s.caution} />
          <Text style={{ color: dw.tx, fontSize: 22, fontWeight: '600', textAlign: 'center' }} accessibilityLiveRegion="polite">{status}</Text>
          {listening
            ? <Text style={{ color: dw.tx, fontSize: 18, textAlign: 'center', lineHeight: 25 }} numberOfLines={4}>{talk.text || '…'}</Text>
            : (
              <>
                {lastYou && <Text style={{ color: dw.tx3, fontSize: 15, textAlign: 'center' }} numberOfLines={2}>{`“${lastYou.text}”`}</Text>}
                {lastOrbi && <Text style={{ color: dw.tx2, fontSize: 17, textAlign: 'center', lineHeight: 24 }} numberOfLines={5}>{lastOrbi.text}</Text>}
              </>
            )}
          {talk.state === 'error' && talk.error && <Text style={{ color: dw.err, textAlign: 'center' }}>{`Couldn’t listen: ${talk.error}`}</Text>}
          {asks.length > 0 && (
            <DwButton title="Review" kind="attention" icon="alert-circle" onPress={() => router.push({ pathname: '/dreamwalker/confirm', params: { id: asks.at(-1)!.id } })} />
          )}
          {busy && !listening && <DwButton title={s.agent === 'speaking' ? 'Interrupt' : 'Stop'} kind="danger" icon="stop" onPress={() => { haptic.tap(); s.stop(); }} />}
        </View>

        {typed ? (
          <>
            {talk.state === 'denied' && (
              <View style={{ alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Text style={{ color: dw.err, textAlign: 'center' }}>Microphone or speech recognition is off for Kaizen. You can dictate with the keyboard instead.</Text>
                <DwButton title="Open Settings" kind="secondary" onPress={() => Linking.openSettings()} />
              </View>
            )}
            <Dictate online={online} onSend={(t) => s.send(t)} />
          </>
        ) : (
          <View style={{ alignItems: 'center', gap: 10 }}>
            <Pressable onPressIn={() => { haptic.select(); void talk.start(); }} onPressOut={talk.stop} disabled={!online}
              accessibilityRole="button" accessibilityLabel="Hold to talk to Orbi" accessibilityHint="Release to send"
              style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center',
                backgroundColor: listening ? dw.acc : dw.surf2, borderWidth: 2, borderColor: listening ? dw.acc : dw.line2, opacity: online ? 1 : 0.4 }}>
              <Ionicons name="mic" size={40} color={listening ? '#0a0c0e' : dw.tx} />
            </Pressable>
            <Text style={{ color: dw.tx3, fontSize: 12 }}>{listening ? 'Release to send' : 'Hold to talk'}</Text>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Fallback when this build has no speech recognition (or it's not allowed): the keyboard's own dictation key. */
function Dictate({ online, onSend }: { online: boolean; onSend(text: string): void }) {
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const send = () => { if (!text.trim() || !online) return; haptic.tap(); onSend(text); setText(''); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <TextInput ref={input} value={text} onChangeText={setText} editable={online} multiline submitBehavior="submit" onSubmitEditing={send}
        returnKeyType="send" placeholder="Tap the 🎤 on your keyboard and speak" placeholderTextColor={dw.tx3} accessibilityLabel="Say or type a command"
        style={{ flex: 1, maxHeight: 120, minHeight: 52, color: dw.tx, fontSize: 17, backgroundColor: dw.surf, borderRadius: 26, paddingHorizontal: 18, paddingTop: 15, paddingBottom: 15, borderWidth: 1, borderColor: text ? dw.acc : dw.line }} />
      {text.trim()
        ? <IconBtn name="arrow-up" label="Send" onPress={send} disabled={!online} filled size={52} />
        : <IconBtn name="mic" label="Start dictating" onPress={() => input.current?.focus()} disabled={!online} size={52} />}
    </View>
  );
}
