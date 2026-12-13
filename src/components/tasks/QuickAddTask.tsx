import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../theme';
import { Row, T } from '../ui';

/**
 * "Add a task" box: opens the full task screen with defaults already picked (P4, the list's day, reminder at the time),
 * so adding is two taps: open, type a title, Create.
 */
export function QuickAddTask({ defaultDay, projectId, placeholder }: {
  onAdded?: () => void; defaultDay?: string; projectId?: string | null; placeholder?: string;
}) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add task"
      onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: 'new', day: defaultDay ?? '', project: projectId ?? '' } })}>
      <Row gap={8} style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 }}>
        <T color={c.muted} style={{ flex: 1, fontSize: 15 }}>{placeholder ?? 'Add a task…'}</T>
        <Row style={{ width: 36, height: 36, borderRadius: 18, justifyContent: 'center', backgroundColor: c.accent }}>
          <Ionicons name="add" size={22} color={c.accentText} />
        </Row>
      </Row>
    </Pressable>
  );
}
