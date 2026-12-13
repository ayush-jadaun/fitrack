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
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Today',
          ...tab('today'),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 8, marginRight: 8 }}>
              {([
                ['search', '/search', 'Search everything'],
                ['chatbubble-ellipses-outline', '/chat', 'Incognito chat'],
                ['settings-outline', '/settings', 'Settings'],
              ] as const).map(([icon, href, label]) => (
                <Pressable key={href} onPress={() => { Haptics.selectionAsync().catch(() => {}); router.push(href); }} accessibilityRole="button" accessibilityLabel={label}
                  style={({ pressed }) => ({ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
                  <Ionicons name={icon} size={22} color={c.text} />
                </Pressable>
              ))}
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
