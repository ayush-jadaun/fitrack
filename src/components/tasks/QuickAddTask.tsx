import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addTask, ensureProject } from '@/database/repositories/tasks';
import { parseQuickAdd } from '@/features/tasks/logic';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { Row, T } from '../ui';

/**
 * One-line add with natural language: "Pay rent tomorrow 9am p1 #Home every month".
 * Shows what was understood as chips before saving. Timed tasks get a reminder at that time.
 */
export function QuickAddTask({ onAdded, defaultDay, projectId, placeholder }: {
  onAdded: () => void; defaultDay?: string; projectId?: string | null; placeholder?: string;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const parsed = text.trim() ? parseQuickAdd(text, new Date()) : null;

  const submit = async () => {
    if (!parsed?.title) return;
    const project_id = parsed.project ? await ensureProject(parsed.project) : projectId ?? null;
    const due_day = parsed.due_day ?? defaultDay ?? null;
    await addTask({
      title: parsed.title, priority: parsed.priority ?? 4, project_id, due_day, due_time: parsed.due_time ?? null,
      recur: parsed.recur ?? null, remind_min: parsed.due_time ? 0 : null,
    });
    haptic.tap();
    setText('');
    onAdded();
  };

  return (
    <View style={{ gap: 6 }}>
      <Row gap={8} style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingLeft: 14, paddingRight: 6 }}>
        <TextInput
          value={text} onChangeText={setText} onSubmitEditing={submit} returnKeyType="done" blurOnSubmit={false}
          placeholder={placeholder ?? 'Add a task… e.g. "Lab file fri 5pm p1 #College"'} placeholderTextColor={c.muted}
          style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 12 }}
        />
        <Pressable onPress={submit} disabled={!parsed?.title} hitSlop={8} accessibilityLabel="Add task"
          style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: parsed?.title ? c.accent : c.surface2 }}>
          <Ionicons name="arrow-up" size={20} color={parsed?.title ? c.accentText : c.muted} />
        </Pressable>
      </Row>
      {parsed && parsed.chips.length > 0 && (
        <Row gap={6} style={{ flexWrap: 'wrap', paddingHorizontal: 4 }}>
          {parsed.chips.map((x) => (
            <View key={x} style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: `${c.accent}22` }}>
              <T v="small" color={c.accent}>{x}</T>
            </View>
          ))}
        </Row>
      )}
    </View>
  );
}
