import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Image } from 'expo-image';
import { useKeepAwake } from 'expo-keep-awake';
import { useDw } from '@/features/dreamwalker/store';
import { clamp01 } from '@/features/dreamwalker/protocol';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { DwButton } from '@/components/dreamwalker/parts';
import { haptic } from '@/components/motion';

const KEYS = [['enter', '⏎ Enter'], ['backspace', '⌫'], ['escape', 'Esc'], ['tab', 'Tab']] as const;

/** Live screen view: the laptop asks first, then tap = click, hold = right click, type and keys. */
const OPTIONS = { ...dwHeader, title: 'Laptop screen' };

export default function DreamwalkerScreen() {
  const screen = useDw((s) => s.screen);
  const screenMsg = useDw((s) => s.screenMsg);
  const frame = useDw((s) => s.frame);
  const online = useDw((s) => s.link === 'online');
  const screenStart = useDw((s) => s.screenStart);
  const screenStop = useDw((s) => s.screenStop);
  const screenInput = useDw((s) => s.screenInput);
  const [box, setBox] = useState({ w: 1, h: 1 });
  const [ratio, setRatio] = useState(16 / 10);
  const [text, setText] = useState('');
  useKeepAwake(); // watching a screen: don't let the phone dim and drop the view

  useEffect(() => () => screenStop(), [screenStop]); // leaving this screen always ends the session

  const at = (x: number, y: number) => ({ x: clamp01(x / box.w), y: clamp01(y / box.h) });
  const type = () => { if (text) { screenInput({ op: 'type', text: text.slice(0, 500) }); setText(''); } };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: dw.bg }} contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={OPTIONS} />

      {screen === 'live' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dw.acc }} />
            <Text style={{ color: dw.tx2, flex: 1, fontSize: 13 }}>Live: tap = click, hold = right click. The laptop shows a bar with Stop.</Text>
            <DwButton title="Stop" kind="danger" onPress={() => { haptic.tap(); screenStop(); }} style={{ minHeight: 36 }} />
          </View>
          <Pressable disabled={!frame} delayLongPress={550}
            onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
            onPress={(e) => { haptic.select(); screenInput({ op: 'click', right: false, ...at(e.nativeEvent.locationX, e.nativeEvent.locationY) }); }}
            onLongPress={(e) => { haptic.heavy(); screenInput({ op: 'click', right: true, ...at(e.nativeEvent.locationX, e.nativeEvent.locationY) }); }}
            accessibilityLabel="The laptop's screen. Tap to click, hold to right click."
            style={{ aspectRatio: ratio, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: dw.line2, alignItems: 'center', justifyContent: 'center' }}>
            {frame
              ? <Image source={{ uri: frame }} style={{ width: '100%', height: '100%' }} contentFit="fill" transition={0} cachePolicy="none"
                  onLoad={(e) => { const { width, height } = e.source; if (width && height && Math.abs(width / height - ratio) > 0.01) setRatio(width / height); }} />
              : <View style={{ alignItems: 'center', gap: 8 }}><ActivityIndicator color={dw.acc} /><Text style={{ color: dw.tx3 }}>Waiting for the first frame…</Text></View>}
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {KEYS.map(([key, label]) => (
              <Pressable key={key} onPress={() => { haptic.select(); screenInput({ op: 'key', key }); }} accessibilityRole="button" accessibilityLabel={`${key} key`}
                style={{ flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: dw.line2, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: dw.tx, fontFamily: dw.mono, fontSize: 13 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={text} onChangeText={setText} onSubmitEditing={type} placeholder="Type on the laptop…" placeholderTextColor={dw.tx3}
              autoCapitalize="none" autoCorrect={false} returnKeyType="send" accessibilityLabel="Text to type on the laptop"
              style={{ flex: 1, color: dw.tx, backgroundColor: dw.surf, borderRadius: 12, paddingHorizontal: 14, minHeight: 44, borderWidth: 1, borderColor: dw.line }} />
            <DwButton title="Type" onPress={type} disabled={!text} />
          </View>
        </>
      ) : screen === 'asking' ? (
        <Center>
          <ActivityIndicator color={dw.acc} />
          <Text style={{ color: dw.tx, fontSize: 16 }}>Waiting for a yes on the laptop…</Text>
          <Text style={{ color: dw.tx3, textAlign: 'center' }}>It asks: “Let your phone see and control this screen”.</Text>
          <DwButton title="Cancel" kind="secondary" onPress={screenStop} />
        </Center>
      ) : (
        <Center>
          <Text style={{ color: dw.tx, fontSize: 20, fontWeight: '600', textAlign: 'center' }}>
            {screen === 'denied' ? 'The laptop said no' : screen === 'ended' ? 'Screen view ended' : 'See and control your laptop'}
          </Text>
          {screenMsg && <Text style={{ color: dw.tx2, textAlign: 'center' }}>{screenMsg}</Text>}
          <View style={{ gap: 6, alignSelf: 'stretch' }}>
            {['A fallback for things Orbi can’t do by itself.', 'The laptop asks first, every session, and shows a bar with Stop.', 'Frames are never stored. Leaving this screen ends the view.'].map((t) => (
              <Text key={t} style={{ color: dw.tx2, fontSize: 14 }}>{`•  ${t}`}</Text>
            ))}
          </View>
          <DwButton title={screen === 'off' ? 'Start screen view' : 'Start again'} icon="desktop-outline" disabled={!online}
            onPress={() => { haptic.tap(); screenStart(); }} style={{ alignSelf: 'stretch' }} />
          {!online && <Text style={{ color: dw.err }}>Laptop offline</Text>}
        </Center>
      )}
    </ScrollView>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 8 }}>{children}</View>;
}
