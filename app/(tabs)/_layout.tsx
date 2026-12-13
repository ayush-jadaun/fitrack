import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Redirect, Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DEFAULT_CFG } from '@/services/sync';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Glass } from '@/components/glass';
import { ModuleIcon } from '@/components/art/ModuleIcon';
import type { IconName } from '@/components/art/data';

const tab = (name: IconName) => ({
  tabBarIcon: ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => (
    <ModuleIcon name={name} color={color as string} size={size} focused={focused} />
  ),
});

// Glass tab bar: the kit's Glass, so it follows the app's light/dark mode (it used to be a dark blur in light mode too).
const TabBarGlass = () => <Glass />;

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
          headerTitle: '', // the screen shows a large title; Today fades a small one in once it scrolls under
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
      <Tabs.Screen name="tasks" options={{
        title: 'Tasks', ...tab('tasks'),
        headerRight: () => (
          <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); router.push('/notes'); }} accessibilityRole="button" accessibilityLabel="Notes"
            style={({ pressed }) => ({ width: 44, height: 44, marginRight: 8, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
            <Ionicons name="document-text-outline" size={22} color={c.text} />
          </Pressable>
        ),
      }} />
    </Tabs>
  );
}
