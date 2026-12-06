import { View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map, type StyleSpecification } from '@maplibre/maplibre-react-native';
import { useColors } from './theme';
import { T } from './ui';

// Free OSM raster tiles; no API key, no account. Personal-scale use fits the OSM tile policy.
const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19 },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

export function RouteMap({ route, height = 260 }: { route: [number, number][]; height?: number }) {
  const c = useColors();
  if (route.length < 2) {
    return (
      <View style={{ height: 80, backgroundColor: c.surface, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }}>
        <T v="muted">No GPS route recorded.</T>
      </View>
    );
  }
  const lons = route.map((p) => p[0]), lats = route.map((p) => p[1]);
  const bounds: [number, number, number, number] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  return (
    <View style={{ height, borderRadius: 12, overflow: 'hidden' }}>
      <Map style={{ flex: 1 }} mapStyle={OSM_STYLE}>
        <Camera initialViewState={{ bounds, padding: { top: 30, bottom: 30, left: 30, right: 30 } }} />
        <GeoJSONSource id="route" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route } }}>
          <Layer id="route-casing" type="line" paint={{ 'line-color': '#0A0A0B', 'line-width': 7 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
          <Layer id="route-line" type="line" paint={{ 'line-color': '#C6F432', 'line-width': 4 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
        </GeoJSONSource>
        <GeoJSONSource id="ends" data={{
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { k: 's' }, geometry: { type: 'Point', coordinates: route[0] } },
            { type: 'Feature', properties: { k: 'e' }, geometry: { type: 'Point', coordinates: route[route.length - 1] } },
          ],
        }}>
          <Layer id="ends-dot" type="circle" paint={{ 'circle-radius': 6, 'circle-color': ['match', ['get', 'k'], 's', '#4ADE80', '#FF5A5F'], 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' }} />
        </GeoJSONSource>
      </Map>
      <T v="small" style={{ position: 'absolute', right: 6, bottom: 4, color: '#333', backgroundColor: '#ffffffcc', paddingHorizontal: 4 }}>
        © OpenStreetMap contributors
      </T>
    </View>
  );
}
