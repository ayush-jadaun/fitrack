import { Pressable } from 'react-native';
import { Redirect, Tabs, router } from 'expo-router';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/components/theme';

type Icon = keyof typeof Ionicons.glyphMap;
const tab = (icon: Icon, active: Icon) => ({
  tabBarIcon: ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => (
    <Ionicons name={focused ? active : icon} color={color as string} size={size} />
  ),
});

export default function TabsLayout() {
  const c = useColors();
  const onboarded = useSettings((s) => s.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;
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
          ...tab('sunny-outline', 'sunny'),
          headerRight: () => (
            <Pressable onPress={() => router.push('/settings')} hitSlop={12} style={{ marginRight: 16 }} accessibilityLabel="Settings">
              <Ionicons name="settings-outline" size={22} color={c.text} />
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="fitness" options={{ title: 'Fitness', ...tab('barbell-outline', 'barbell') }} />
      <Tabs.Screen name="attendance" options={{ title: 'Attendance', ...tab('school-outline', 'school') }} />
      <Tabs.Screen name="money" options={{ title: 'Money', ...tab('wallet-outline', 'wallet') }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', ...tab('checkbox-outline', 'checkbox') }} />
      {/* fitness sub-screens: still tab routes (links keep working), reached from the Fitness tab */}
      <Tabs.Screen name="nutrition" options={{ title: 'Nutrition', href: null }} />
      <Tabs.Screen name="workout" options={{ title: 'Workout', href: null }} />
      <Tabs.Screen name="run" options={{ title: 'Run', href: null }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress', href: null }} />
    </Tabs>
  );
}
