import { useEffect, useState } from 'react';
import { ActivityIndicator, NativeModules, ScrollView, Text, TurboModuleRegistry, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { File } from 'expo-file-system';

// Shared in-app viewer for local files (Documents, files Orbi sends). Images: pinch to zoom on iPhone.
// PDFs: inside the app on iPhone (WebKit renders them natively); Android's WebView can't, so callers fall back
// to the system viewer there. Text: monospaced, first 512 KB.

// react-native-webview ships with the native build from Dec 2026 on; older installs fall back to the share sheet.
const hasWebView = !!(NativeModules.RNCWebViewModule ?? TurboModuleRegistry.get('RNCWebViewModule'));
// eslint-disable-next-line @typescript-eslint/no-require-imports -- only load the native view when the build has it
const WebView = hasWebView ? (require('react-native-webview') as typeof import('react-native-webview')).WebView : null;

export type ViewKind = 'image' | 'pdf' | 'text' | 'other';
export type ViewerColors = { bg: string; text: string; muted: string; accent: string };

const MAX_TEXT = 512 * 1024;
const pdfInApp = !!WebView && process.env.EXPO_OS === 'ios';

/** Whether this build can show the file inside the app (otherwise: share sheet / system viewer). */
export const canViewInApp = (kind: ViewKind) => kind === 'image' || kind === 'text' || (kind === 'pdf' && pdfInApp);

export function FileBody({ uri, kind, colors }: { uri: string; kind: ViewKind; colors: ViewerColors }) {
  const { width, height } = useWindowDimensions();
  if (kind === 'image') {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} maximumZoomScale={5} minimumZoomScale={1} centerContent
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
        <Image source={{ uri }} style={{ width, height: height * 0.85 }} contentFit="contain" accessibilityIgnoresInvertColors />
      </ScrollView>
    );
  }
  if (kind === 'pdf' && WebView && pdfInApp) {
    return (
      <WebView source={{ uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={uri.slice(0, uri.lastIndexOf('/') + 1)}
        style={{ flex: 1, backgroundColor: colors.bg }} />
    );
  }
  if (kind === 'text') return <TextBody uri={uri} colors={colors} />;
  return null;
}

function TextBody({ uri, colors }: { uri: string; colors: ViewerColors }) {
  const [text, setText] = useState<string | null>(null);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    let live = true;
    const f = new File(uri);
    const big = (f.size ?? 0) > MAX_TEXT;
    (big ? f.bytes().then((b) => new TextDecoder().decode(b.subarray(0, MAX_TEXT))) : f.text())
      .then((t) => { if (live) { setText(t); setCut(big); } })
      .catch(() => { if (live) setText(''); });
    return () => { live = false; };
  }, [uri]);
  if (text === null) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={colors.accent} /></View>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text selectable style={{ color: colors.text, fontSize: 13, lineHeight: 19, fontFamily: process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace' }}>
        {text || '(empty file)'}
      </Text>
      {cut && <Text style={{ color: colors.muted, fontSize: 12 }}>Showing the first 512 KB. Share it to see the whole file.</Text>}
    </ScrollView>
  );
}
