import { DEFAULT_CFG } from '@/services/sync';
import { Pressable } from 'react-native';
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

export default function TabsLayout() {
  const c = useColors();
  const onboarded = useSettings((s) => s.onboarded);
  if (!onboarded) return <Redirect href={DEFAULT_CFG ? '/login' : '/onboarding'} />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '800' },
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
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
            <Pressable onPress={() => router.push('/settings')} hitSlop={12} style={{ marginRight: 16 }} accessibilityLabel="Settings">
              <Ionicons name="settings-outline" size={22} color={c.text} />
            </Pressable>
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
