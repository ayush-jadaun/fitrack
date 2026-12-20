import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { ThemeProvider as MateTheme } from '@native-mate/core';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { migrate } from '@/database/migrations';
import { useSettings, getSettings } from '@/hooks/useSettings';
import { recoverActiveRun } from '@/features/running/tracker'; // importing it also registers the background location task at startup
import { rescheduleNotifications } from '@/services/notifications';
import { syncSteps } from '@/services/health';
import { syncNow } from '@/services/sync';
import { pullFoodCatalog } from '@/services/foodCatalog';
import { refreshWidgets, syncWidgets } from '@/features/today/widgets';
import { useColors } from '@/components/theme';
import { T } from '@/components/ui';
import { DialogHost } from '@/components/Dialog';
import { ToastHost } from '@/components/undo';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { NotificationRouter } from '@/components/NotificationRouter';
import { SheetFrame, SHEET_ROUTES } from '@/components/SheetFrame';
import { ConfettiHost } from '@/components/motion';

// pulled rows may include settings: reload the store after each sync
const autoSync = () => syncNow().then((r) => { if (r !== 'off') return useSettings.getState().load(); }).catch((e) => console.warn('sync', e));

let dbReady = false; // AppState can report 'active' before migrations finish on a cold start

export default function RootLayout() {
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');
  const c = useColors();

  useEffect(() => {
    (async () => {
      await migrate();
      await useSettings.getState().load();
      setState('ready');
      dbReady = true;
      syncWidgets().catch((e) => console.warn('widgets', e)); // home-screen widget / Siri taps made while closed
      recoverActiveRun().catch(() => {});
      rescheduleNotifications();
      if (getSettings().healthEnabled) syncSteps().catch(() => {});
      autoSync();
      pullFoodCatalog().catch((e) => console.warn('food catalog', e)); // new foods from Supabase food_catalog
    })().catch((e) => setState(e instanceof Error ? e : new Error(String(e))));

    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') { rescheduleNotifications(); autoSync(); if (dbReady) refreshWidgets().catch(() => {}); } // reminders and widgets reflect what was just logged
      if (s === 'active') {
        autoSync(); if (getSettings().healthEnabled) syncSteps(2).catch(() => {}); // pick up the other phone's changes
        if (dbReady) syncWidgets().catch((e) => console.warn('widgets', e));
      }
    });
    return () => sub.remove();
  }, []);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {state === 'loading' ? <ActivityIndicator color={c.accent} /> : <T color={c.danger}>Database error: {state.message}</T>}
      </View>
    );
  }

  const isLight = c.bg === '#FFFFFF';
  const base = isLight ? DefaultTheme : DarkTheme;
  // native-mate components themed with FitOS colours (lime on near-black / dark green on white)
  const mate = { colors: {
    background: c.bg, surface: c.surface, surfaceRaised: c.surface2, border: c.border, input: c.surface2,
    primary: c.accent, onPrimary: c.accentText, ring: c.accent, foreground: c.text, onBackground: c.text, onSurface: c.text,
    muted: c.muted, destructive: c.danger, onDestructive: '#FFFFFF', success: c.good, onSuccess: '#0A0A0B',
    warning: c.warn, onWarning: '#0A0A0B', info: c.protein, onInfo: '#0A0A0B', overlay: '#000000AA',
  } };
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <MateTheme preset="zinc" forcedColorScheme={isLight ? 'light' : 'dark'} overrides={mate}>
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.bg, card: c.bg, text: c.text, border: c.border, primary: c.accent } }}>
      <StatusBar style={isLight ? 'dark' : 'light'} />
      <DialogHost />
      <Stack screenLayout={({ route, navigation, options, children }) => SHEET_ROUTES.has(route.name)
        ? <SheetFrame title={options.title} onClose={() => navigation.goBack()}>{children}</SheetFrame> : children}
        screenListeners={{ transitionStart: () => Keyboard.dismiss() }}
        screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
        <Stack.Screen name="nutrition/index" options={{ title: 'Nutrition' }} />
        <Stack.Screen name="workout/index" options={{ title: 'Workout' }} />
        <Stack.Screen name="run/index" options={{ title: 'Run' }} />
        <Stack.Screen name="progress/index" options={{ title: 'Progress' }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="notes/index" options={{ title: 'Notes' }} />
        <Stack.Screen name="chat" options={{ title: 'Incognito chat' }} />
        <Stack.Screen name="search" options={{ presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="docs/index" options={{ title: 'Documents' }} />
        <Stack.Screen name="docs/[id]" options={{ title: 'Document' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="settings/targets" options={{ title: 'Targets & profile' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="settings/appearance" options={{ title: 'Units & appearance' }} />
        <Stack.Screen name="settings/data" options={{ title: 'Data & backup' }} />
        <Stack.Screen name="settings/sync" options={{ title: 'Cloud sync' }} />
        <Stack.Screen name="forecast" options={{ title: 'Forecast' }} />
        <Stack.Screen name="run/active" options={{ title: 'Recording', headerBackVisible: false, gestureEnabled: false }} />
        <Stack.Screen name="run/[id]" options={{ title: 'Activity' }} />
        <Stack.Screen name="run/card" options={{ title: 'Share card' }} />
        <Stack.Screen name="run/manual" options={{ title: 'Manual entry', presentation: 'modal' }} />
        <Stack.Screen name="workout/active" options={{ title: 'Workout', gestureEnabled: false }} />
        <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
        <Stack.Screen name="workout/routine" options={{ title: 'Routine' }} />
        <Stack.Screen name="workout/exercise" options={{ title: 'Exercise' }} />
        <Stack.Screen name="nutrition/add" options={{ title: 'Add food', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="nutrition/food" options={{ title: 'Custom food', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="nutrition/recipe" options={{ title: 'Home recipe', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="nutrition/drink" options={{ title: 'Coffee / tea', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="nutrition/protein" options={{ title: 'Protein shake', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="nutrition/eggs" options={{ title: 'Eggs', presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="body/index" options={{ title: 'Body' }} />
        <Stack.Screen name="workout/done" options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="workout/records" options={{ title: 'Personal records' }} />
        <Stack.Screen name="workout/muscles" options={{ title: 'Muscle map' }} />
        <Stack.Screen name="workout/plan" options={{ title: 'Plan my week' }} />
        <Stack.Screen name="workout/ratings" options={{ title: 'Ratings' }} />
        <Stack.Screen name="workout/history" options={{ title: 'Workout history' }} />
        <Stack.Screen name="workout/goals" options={{ title: 'Strength goals' }} />
        <Stack.Screen name="workout/goal" options={{ title: 'Goal' }} />
        <Stack.Screen name="tasks/note/[id]" options={{ title: 'Note' }} />
        {/* Presentation must be known before these mount: set from inside the screen, iOS re-wraps and remounts it. */}
        <Stack.Screen name="dreamwalker/confirm" options={{ title: 'Confirm', presentation: 'modal' }} />
        <Stack.Screen name="dreamwalker/voice" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack>
      <ToastHost />
      <UpdatePrompt />
      <NotificationRouter />
      <ConfettiHost />
    </ThemeProvider>
    </MateTheme>
    </GestureHandlerRootView>
  );
}
