import { ScrollView, useWindowDimensions } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { docUri, getDoc } from '@/database/repositories/docs';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Loading, Screen, T } from '@/components/ui';

/** Full-screen image document. Pinch to zoom on iPhone (ScrollView zoom is iOS-only). */
export default function DocView() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width, height } = useWindowDimensions();
  const { data } = useQuery(() => getDoc(id), [id]);
  if (data === undefined) return <Loading />;
  if (!data) return <Screen><T v="muted">Document not found.</T></Screen>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} maximumZoomScale={5} minimumZoomScale={1} centerContent
      showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
      <Stack.Screen options={{ title: data.title }} />
      <Image source={{ uri: docUri(data) }} style={{ width, height: height * 0.85 }} contentFit="contain" />
    </ScrollView>
  );
}
