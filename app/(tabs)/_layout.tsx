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
          tabBarLabel: 'Home',
          ...tab('home-outline', 'home'),
          headerRight: () => (
            <Pressable onPress={() => router.push('/settings')} hitSlop={12} style={{ marginRight: 16 }} accessibilityLabel="Settings">
              <Ionicons name="settings-outline" size={22} color={c.text} />
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="run" options={{ title: 'Run', ...tab('walk-outline', 'walk') }} />
      <Tabs.Screen name="workout" options={{ title: 'Workout', ...tab('barbell-outline', 'barbell') }} />
      <Tabs.Screen name="nutrition" options={{ title: 'Nutrition', ...tab('nutrition-outline', 'nutrition') }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress', ...tab('stats-chart-outline', 'stats-chart') }} />
    </Tabs>
  );
}
