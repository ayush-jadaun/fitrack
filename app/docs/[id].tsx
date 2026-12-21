import { Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { docUri, getDoc, type Doc } from '@/database/repositories/docs';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Loading, Screen, T } from '@/components/ui';
import { FileBody, canViewInApp } from '@/components/FileViewer';

const shareDoc = (d: Doc) =>
  Sharing.shareAsync(docUri(d), d.kind === 'pdf' ? { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: d.title } : { dialogTitle: d.title });

/** Document viewer: images (pinch to zoom on iPhone) and PDFs inside the app, with a share button. */
export default function DocView() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useQuery(() => getDoc(id), [id]);
  if (data === undefined) return <Loading />;
  if (!data) return <Screen><T v="muted">Document not found.</T></Screen>;

  const kind = data.kind === 'file' ? 'other' : data.kind;
  const header = (
    <Stack.Screen options={{
      title: data.title,
      headerRight: () => (
        <Pressable onPress={() => shareDoc(data)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Share">
          <Ionicons name="share-outline" size={22} color={c.text} />
        </Pressable>
      ),
    }} />
  );

  if (canViewInApp(kind)) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header}
        <FileBody uri={docUri(data)} kind={kind} colors={{ bg: c.bg, text: c.text, muted: c.muted, accent: c.accent }} />
      </View>
    );
  }

  return (
    <Screen>
      {header}
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 48 }}>
        <Ionicons name={data.kind === 'pdf' ? 'document-text-outline' : 'document-outline'} size={48} color={c.accent} />
        <T v="h3" style={{ textAlign: 'center' }}>{data.title}</T>
        <T v="muted" style={{ textAlign: 'center' }}>{'Opens in your phone\'s viewer.'}</T>
        <Btn title="Open" icon="open-outline" onPress={() => shareDoc(data)} />
      </View>
    </Screen>
  );
}
