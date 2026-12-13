import { useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { addTask, deleteTask, ensureProject } from '@/database/repositories/tasks';
import { parseQuickAdd, validTitle } from '@/features/tasks/logic';
import { toast } from '../undo';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { Row, T } from '../ui';

/**
 * One-line add with natural language: "Assignment 6pm p1", "Pay rent tomorrow 9am #Home every month".
 * Shows what was understood as chips, creates the task on submit (Undo in the toast). Dated tasks get a reminder
 * at their time (9:00 without one). ⤢ opens the full form with the text so far.
 */
export function QuickAddTask({ onAdded, defaultDay, projectId, placeholder, autoFocus }: {
  onAdded?: () => void; defaultDay?: string; projectId?: string | null; placeholder?: string; autoFocus?: boolean;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const parsed = text.trim() ? parseQuickAdd(text, new Date()) : null;

  const submit = async () => {
    if (!parsed || !validTitle(parsed.title)) {
      Keyboard.dismiss();
      if (text.trim()) { haptic.error(); toast('Add a name for the task, e.g. "assignment 6pm p1"'); }
      return;
    }
    const project_id = parsed.project ? await ensureProject(parsed.project) : projectId ?? null;
    const due_day = parsed.due_day ?? defaultDay ?? null;
    const id = await addTask({
      title: parsed.title, priority: parsed.priority ?? 4, project_id, due_day, due_time: parsed.due_time ?? null,
      recur: parsed.recur ?? null, reminds: due_day ? [0] : [],
    });
    haptic.success();
    setText('');
    onAdded?.();
    toast(`Added "${parsed.title}"`, async () => { await deleteTask(id); onAdded?.(); });
  };

  const details = () => router.push({ pathname: '/tasks/[id]', params: { id: 'new', title: text.trim(), day: defaultDay ?? '', project: projectId ?? '' } });

  return (
    <View style={{ gap: 6 }}>
      <Row gap={4} style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingLeft: 14, paddingRight: 6 }}>
        <TextInput
          value={text} onChangeText={setText} onSubmitEditing={submit} returnKeyType="done" submitBehavior="submit" autoFocus={autoFocus}
          placeholder={placeholder ?? 'Add a task… e.g. "Assignment 6pm p1"'} placeholderTextColor={c.muted}
          style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 12 }}
        />
        <Pressable onPress={details} hitSlop={6} accessibilityLabel="Open the full task form"
          style={{ width: 32, height: 36, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="expand-outline" size={18} color={c.muted} />
        </Pressable>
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
