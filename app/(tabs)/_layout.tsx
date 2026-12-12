import { DEFAULT_CFG } from '@/services/sync';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Redirect, Tabs, router } from 'expo-router';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/components/theme';
import { ModuleIcon } from '@/components/art/ModuleIcon';
import type { IconName } from '@/components/art/data';

const tab = (name: IconName) => ({
  tabBarIcon: ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => (
    <ModuleIcon name={name} color={color as string} size={size} focused={focused} />
  ),
});

// Glass tab bar: iOS 26 Liquid Glass, frosted blur on older iOS, translucent on Android (blur there is costly).
function TabBarGlass() {
  const c = useColors();
  if (Platform.OS !== 'ios') return <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg + 'E6' }]} />;
  return isLiquidGlassAvailable()
    ? <GlassView style={StyleSheet.absoluteFill} glassEffectStyle="regular" />
    : <BlurView style={StyleSheet.absoluteFill} tint="systemChromeMaterialDark" intensity={80} />;
}

export default function TabsLayout() {
  const c = useColors();
  const onboarded = useSettings((s) => s.onboarded);
  if (!onboarded) return <Redirect href={DEFAULT_CFG ? '/login' : '/onboarding'} />;
  return (
    <Tabs
      screenListeners={{ tabPress: () => { Haptics.selectionAsync().catch(() => {}); } }}
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '800' },
        tabBarStyle: { position: 'absolute', backgroundColor: 'transparent', borderTopColor: c.line, elevation: 0 },
        tabBarBackground: () => <TabBarGlass />,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Today',
          ...tab('today'),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 20, marginRight: 16 }}>
              <Pressable onPress={() => router.push('/chat')} hitSlop={12} accessibilityLabel="Incognito chat">
                <Ionicons name="chatbubble-ellipses-outline" size={22} color={c.text} />
              </Pressable>
              <Pressable onPress={() => router.push('/settings')} hitSlop={12} accessibilityLabel="Settings">
                <Ionicons name="settings-outline" size={22} color={c.text} />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tabs.Screen name="fitness" options={{ title: 'Fitness', ...tab('fitness') }} />
      <Tabs.Screen name="attendance" options={{ title: 'Attendance', ...tab('attendance') }} />
      <Tabs.Screen name="money" options={{ title: 'Money', ...tab('money') }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', ...tab('tasks') }} />
    </Tabs>
  );
}
