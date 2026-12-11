import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Run } from '@/database/repositories/runs';
import { loadRawPoints } from './tracker';

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1 from the raw samples (one trkseg per recording segment so pauses are preserved). */
export async function exportGpx(run: Run) {
  const pts = await loadRawPoints(run.id);
  const segs = new Map<number, typeof pts>();
  for (const p of pts) segs.set(p.segment, [...(segs.get(p.segment) ?? []), p]);
  const body = [...segs.values()].map((seg) =>
    `<trkseg>\n${seg.map((p) =>
      `<trkpt lat="${p.lat}" lon="${p.lon}">${p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : ''}<time>${new Date(p.ts).toISOString()}</time></trkpt>`,
    ).join('\n')}\n</trkseg>`).join('\n');
  const name = `${run.mode === 'walk' ? 'Walk' : 'Run'} ${new Date(run.start_time).toLocaleString()}`;
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Kaizen" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><time>${new Date(run.start_time).toISOString()}</time></metadata>
<trk><name>${esc(name)}</name><type>${run.mode === 'walk' ? 'walking' : 'running'}</type>
${body}
</trk>
</gpx>`;
  const file = new File(Paths.cache, `kaizen-${new Date(run.start_time).toISOString().slice(0, 10)}-${run.id.slice(0, 6)}.gpx`);
  if (file.exists) file.delete();
  file.create();
  await file.write(gpx);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', dialogTitle: 'Export GPX' });
}
