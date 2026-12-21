import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, View } from 'react-native';
import { Redirect, Stack, router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { nextAutoPrompt, useDw } from '@/features/dreamwalker/store';
import { dwLog, useMountLog } from '@/features/dreamwalker/debug';
import { dw } from '@/features/dreamwalker/theme';
import { ActivityBar, CHAT_OPTIONS, Composer, MessageList, Notices } from '@/components/dreamwalker/chat';
import { haptic } from '@/components/motion';

/** Chat with Orbi. This screen only wires things up; the pieces live in components/dreamwalker/chat.tsx. */
export default function DreamwalkerChat() {
  const link = useDw((s) => s.link);
  const autoPrompt = useDw((s) => nextAutoPrompt(s.asks)?.id);
  const restore = useDw((s) => s.restore);
  const headerH = useHeaderHeight();
  const keyboardOpen = useKeyboardOpen();
  useMountLog('chat');

  useEffect(() => { void restore(); }, [restore]);

  // A new question opens the full prompt once. The "opened" mark is in the store and set before navigating, so a
  // re-render or a remount of this screen can't push the same prompt again.
  useEffect(() => {
    if (!autoPrompt) return;
    dwLog('auto-open prompt', autoPrompt);
    useDw.getState().markPrompted(autoPrompt);
    haptic.heavy();
    router.push({ pathname: '/dreamwalker/confirm', params: { id: autoPrompt } });
  }, [autoPrompt]);

  if (link === 'restoring') return <View style={{ flex: 1, backgroundColor: dw.bg, justifyContent: 'center' }}><ActivityIndicator color={dw.acc} /></View>;
  if (link === 'unpaired' || link === 'bad-code') return <Redirect href="/dreamwalker/pair" />;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: dw.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerH : 0}>
      <Stack.Screen options={CHAT_OPTIONS} />
      <Notices />
      <MessageList />
      <ActivityBar />
      <Composer keyboardOpen={keyboardOpen} />
    </KeyboardAvoidingView>
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
}
