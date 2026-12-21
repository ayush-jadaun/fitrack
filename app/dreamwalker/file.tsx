import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { fileKind, useDw } from '@/features/dreamwalker/store';
import { fmtSize } from '@/features/dreamwalker/protocol';
import { dw, dwHeader } from '@/features/dreamwalker/theme';
import { DwButton } from '@/components/dreamwalker/parts';
import { FileBody, canViewInApp } from '@/components/FileViewer';

const COLORS = { bg: dw.bg, text: dw.tx, muted: dw.tx3, accent: dw.acc };

/** A file Orbi sent: images, PDFs (iPhone) and text inside the app; anything else via the share sheet. */
export default function DreamwalkerFile() {
  const { url, name = 'file', size } = useLocalSearchParams<{ url: string; name?: string; size?: string }>();
  const file = useMemo(() => ({ url, name }), [url, name]);
  const kind = fileKind(name);
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    useDw.getState().fetchFile(file).then((u) => { if (live) setUri(u); }, (e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [file]);

  const options = useMemo(() => ({
    ...dwHeader, title: name,
    headerRight: () => (
      <Pressable onPress={() => void useDw.getState().shareFile(file)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Save or share">
        <Ionicons name="share-outline" size={22} color={dw.tx} />
      </Pressable>
    ),
  }), [name, file]);

  return (
    <View style={{ flex: 1, backgroundColor: dw.bg }}>
      <Stack.Screen options={options} />
      {error ? (
        <Center icon="alert-circle-outline" color={dw.err} title={error} />
      ) : !uri ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <ActivityIndicator color={dw.acc} />
          <Text style={{ color: dw.tx3 }}>Getting {name}…</Text>
        </View>
      ) : canViewInApp(kind) ? (
        <FileBody uri={uri} kind={kind} colors={COLORS} />
      ) : (
        <Center icon={kind === 'pdf' ? 'document-text-outline' : 'document-outline'} color={dw.acc} title={name}
          sub={[fmtSize(Number(size) || undefined), 'Opens in your phone’s viewer.'].filter(Boolean).join(' · ')}
          action={<DwButton title="Open or save" icon="open-outline" onPress={() => void useDw.getState().shareFile(file)} />} />
      )}
    </View>
  );
}

function Center({ icon, color, title, sub, action }: { icon: 'alert-circle-outline' | 'document-text-outline' | 'document-outline'; color: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }}>
      <Ionicons name={icon} size={48} color={color} />
      <Text style={{ color: dw.tx, fontSize: 17, fontWeight: '600', textAlign: 'center' }}>{title}</Text>
      {sub && <Text style={{ color: dw.tx3, textAlign: 'center' }}>{sub}</Text>}
      {action}
    </View>
  );
}
