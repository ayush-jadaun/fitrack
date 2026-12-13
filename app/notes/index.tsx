import { NotesList } from '@/components/tasks/NotesList';

/** Notes live on their own screen (opened from the Tasks header), not as a switch inside the Tasks tab. */
export default function NotesScreen() {
  return <NotesList header={<></>} />;
}
