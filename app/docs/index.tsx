import { useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { addDoc, deleteDocUndoable, listDocs, renameDoc, togglePin, type Doc } from '@/database/repositories/docs';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Input, Item, Loading, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

const ICON = { image: 'image-outline', pdf: 'document-text-outline', file: 'document-outline' } as const;
const TOP = 5; // pinned + newest; the rest behind "Show all"

/** Documents you need now and then: academic calendar, timetables, receipts. Kept on this phone. */
export default function Docs() {
  const c = useColors();
  const { data, reload } = useQuery(listDocs);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');

  const save = (uri: string, name: string, mime?: string | null) =>
    Alert.prompt('Name it', `e.g. "Academic calendar". Leave empty to use "${name}".`, async (title) => {
      await addDoc(title, uri, name, mime);
      haptic.success();
      reload();
    });

  const add = () => Alert.alert('Add document', undefined, [
    { text: 'Photo or screenshot', onPress: async () => {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (!r.canceled) save(r.assets[0].uri, r.assets[0].fileName ?? 'Photo.jpg', r.assets[0].mimeType ?? 'image/jpeg');
    } },
    { text: 'File (PDF…)', onPress: async () => {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!r.canceled) save(r.assets[0].uri, r.assets[0].name, r.assets[0].mimeType);
    } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const manage = (d: Doc) => Alert.alert(d.title, undefined, [
    { text: d.pinned ? 'Unpin' : 'Pin to top', onPress: () => togglePin(d).then(reload) },
    { text: 'Rename', onPress: () => Alert.prompt('Rename', d.title, (t) => { if (t.trim()) renameDoc(d.id, t).then(reload); }) },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      haptic.heavy();
      const undo = await deleteDocUndoable(d);
      reload();
      toast(`Deleted “${d.title}”`, async () => { await undo(); reload(); });
    } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  if (!data) return <Loading />;
  const needle = q.trim().toLowerCase();
  const shown = !all ? data.slice(0, TOP) : needle ? data.filter((d) => d.title.toLowerCase().includes(needle)) : data;
  return (
    <Screen footer={data.length ? <Btn title="Add document" icon="add" onPress={add} style={{ flex: 1 }} /> : undefined}>
      <Stack.Screen options={{ title: 'Documents' }} />
      {all && <Input placeholder={`Search ${data.length} documents`} value={q} onChangeText={setQ} autoCorrect={false} clearButtonMode="while-editing" />}
      {data.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {shown.map((d) => (
            <Item key={d.id} icon={d.pinned ? 'pin' : ICON[d.kind]} iconColor={d.pinned ? c.accent : undefined} title={d.title}
              sub={`${d.kind === 'image' ? 'Image' : d.kind === 'pdf' ? 'PDF' : 'File'} · ${new Date(d.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}
              onPress={() => router.push({ pathname: '/docs/[id]', params: { id: d.id } })} onLongPress={() => manage(d)} />
          ))}
          {!all && data.length > TOP && (
            <Item title={`Show all ${data.length}`} icon="albums-outline" onPress={() => setAll(true)} />
          )}
          {all && needle && !shown.length && <T v="muted" style={{ paddingVertical: 12 }}>{`Nothing called “${q.trim()}”.`}</T>}
        </Card>
      ) : (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 48 }}>
          <Ionicons name="folder-open-outline" size={44} color={c.accent} />
          <T v="h3">No documents yet</T>
          <T v="muted" style={{ textAlign: 'center' }}>Add your academic calendar, timetable or anything you check now and then.</T>
          <Btn title="Add document" icon="add" onPress={add} />
        </View>
      )}
      {data.length > 0 && <T v="small" style={{ textAlign: 'center' }}>Hold a document to pin, rename or delete</T>}
    </Screen>
  );
}
