import { NativeModules, Pressable, ScrollView, TurboModuleRegistry, View, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { docUri, getDoc, type Doc } from '@/database/repositories/docs';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Loading, Screen, T } from '@/components/ui';

// react-native-webview ships with the native build from Dec 2026 on; older installs fall back to the share sheet.
const hasWebView = !!(NativeModules.RNCWebViewModule ?? TurboModuleRegistry.get('RNCWebViewModule'));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- only load the native view when the build has it
const WebView = hasWebView ? (require('react-native-webview') as typeof import('react-native-webview')).WebView : null;

const shareDoc = (d: Doc) =>
  Sharing.shareAsync(docUri(d), d.kind === 'pdf' ? { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: d.title } : { dialogTitle: d.title });

/** Document viewer: images (pinch to zoom on iPhone) and PDFs inside the app, with a share button. */
export default function DocView() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const { data } = useQuery(() => getDoc(id), [id]);
  if (data === undefined) return <Loading />;
  if (!data) return <Screen><T v="muted">Document not found.</T></Screen>;

  const uri = docUri(data);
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

  if (data.kind === 'image') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} maximumZoomScale={5} minimumZoomScale={1} centerContent
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
        {header}
        <Image source={{ uri }} style={{ width, height: height * 0.85 }} contentFit="contain" />
      </ScrollView>
    );
  }

  // iOS WebKit renders PDFs natively (zoom, page scrolling). Android's WebView can't, so it uses the system viewer.
  if (data.kind === 'pdf' && WebView && process.env.EXPO_OS === 'ios') {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header}
        <WebView source={{ uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={uri.slice(0, uri.lastIndexOf('/') + 1)}
          style={{ flex: 1, backgroundColor: c.bg }} />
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
