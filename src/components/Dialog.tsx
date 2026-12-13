import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Alert as RNAlert, Text, View, type AlertButton } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useColors } from './theme';
import { TopLayer } from './glass';
import { Button } from './nm/button';
import { Input } from './nm/input';

type Dialog = { title: string; message?: string; buttons: AlertButton[]; prompt?: (text: string) => void };
let show: ((d: Dialog) => void) | null = null;

/**
 * Drop-in for React Native's Alert, rendered in FitOS style instead of the system dialog.
 * Same call shape: Alert.alert(title, message?, buttons?). Alert.prompt works on Android too.
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const d = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] };
    if (show) show(d); else RNAlert.alert(title, message, buttons);
  },
  prompt(title: string, message?: string, onSubmit?: (text: string) => void) {
    const d: Dialog = { title, message, buttons: [{ text: 'Cancel', style: 'cancel' }, { text: 'Save' }], prompt: onSubmit ?? (() => {}) };
    if (show) show(d); else RNAlert.alert(title, message);
  },
};

/** Mount once near the app root. Dialogs queue, so a dialog opened from another dialog's button still shows. */
export function DialogHost() {
  const c = useColors();
  const [queue, setQueue] = useState<Dialog[]>([]);
  const [text, setText] = useState('');
  useEffect(() => {
    show = (d) => setQueue((q) => [...q, d]);
    return () => { show = null; };
  }, []);
  const d = queue[0];

  const close = (b?: AlertButton) => {
    setQueue((q) => q.slice(1));
    const t = text;
    setText('');
    if (!b) return;
    // prompt: the non-cancel button submits the typed text
    if (d?.prompt && b.style !== 'cancel') d.prompt(t.trim());
    else b.onPress?.();
  };
  const cancel = d?.buttons.find((b) => b.style === 'cancel');
  const stacked = (d?.buttons.length ?? 0) > 2;

  const body = (
    <Pressable onPress={() => close(cancel)} accessibilityLabel="Dismiss" accessible={false} style={{ flex: 1, backgroundColor: '#000000B3', justifyContent: 'center', padding: 24 }}>
      {d && (
        <Pressable onPress={() => {}} accessibilityViewIsModal style={{ backgroundColor: c.surface, borderRadius: 22, borderWidth: 1, borderColor: c.line, padding: 20, gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '700', color: c.text }}>{d.title}</Text>
            {d.message ? <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted }}>{d.message}</Text> : null}
          </View>
          {d.prompt && <Input value={text} onChangeText={setText} autoFocus placeholder="Name" />}
          <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 8 }}>
            {d.buttons.map((b, i) => {
              const last = i === d.buttons.length - 1;
              const variant = b.style === 'destructive' ? 'destructive' : b.style === 'cancel' ? 'ghost' : last && !stacked ? 'default' : 'outline';
              return (
                <View key={`${b.text}-${i}`} style={stacked ? undefined : { flex: 1 }}>
                  <Button variant={variant} fullWidth onPress={() => close(b)}>{b.text ?? 'OK'}</Button>
                </View>
              );
            })}
          </View>
        </Pressable>
      )}
    </Pressable>
  );

  // iOS: an RN Modal can't present while a formSheet is up (the root controller is already presenting), so dialogs
  // opened from a sheet would never show and would block the queue. Render above everything instead.
  if (Platform.OS === 'ios') {
    if (!d) return null;
    return (
      <TopLayer>
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ flex: 1 }}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>{body}</KeyboardAvoidingView>
        </Animated.View>
      </TopLayer>
    );
  }
  return (
    <Modal visible={!!d} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(cancel)}>
      {body}
    </Modal>
  );
}
