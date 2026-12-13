import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { addDoc, deleteDoc, docUri, listDocs, renameDoc, togglePin, type Doc } from '@/database/repositories/docs';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Item, Loading, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';

const ICON = { image: 'image-outline', pdf: 'document-text-outline', file: 'document-outline' } as const;

/** Open a document: images in the app (zoomable), PDFs and other files in the phone's own viewer. */
async function openDoc(d: Doc) {
  if (d.kind === 'image') return router.push({ pathname: '/docs/[id]', params: { id: d.id } });
  if (!(await Sharing.isAvailableAsync())) return Alert.alert("Can't open files on this device");
  await Sharing.shareAsync(docUri(d), d.kind === 'pdf' ? { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' } : undefined);
}

/** Documents you need now and then: academic calendar, timetables, receipts. Kept on this phone. */
export default function Docs() {
  const c = useColors();
  const { data, reload } = useQuery(listDocs);

  const save = (uri: string, name: string, mime?: string | null) =>
    Alert.prompt('Name it', `e.g. "Academic calendar". Leave empty to use "${name}".`, async (title) => {
      await addDoc(title, uri, name, mime);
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
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert('Delete document?', d.title, [
      { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteDoc(d).then(reload) },
    ]) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  if (!data) return <Loading />;
  return (
    <Screen>
      <Stack.Screen options={{
        title: 'Documents',
        headerRight: () => <Pressable onPress={add} hitSlop={12} accessibilityLabel="Add document"><Ionicons name="add" size={26} color={c.text} /></Pressable>,
      }} />
      {data.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {data.map((d) => (
            <Item key={d.id} icon={d.pinned ? 'pin' : ICON[d.kind]} iconColor={d.pinned ? c.accent : undefined} title={d.title}
              sub={`${d.kind === 'image' ? 'Image' : d.kind === 'pdf' ? 'PDF' : 'File'} · ${new Date(d.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}
              onPress={() => openDoc(d)} onLongPress={() => manage(d)} />
          ))}
        </Card>
      ) : (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 48 }}>
          <Ionicons name="folder-open-outline" size={44} color={c.accent} />
          <T v="h3">No documents yet</T>
          <T v="muted" style={{ textAlign: 'center' }}>Add your academic calendar, timetable or anything you check now and then.</T>
          <Btn title="Add document" icon="add" onPress={add} />
        </View>
      )}
      {data.length > 0 && <T v="small" style={{ textAlign: 'center' }}>Tap to open · hold to pin, rename or delete · stored only on this phone</T>}
    </Screen>
  );
}
