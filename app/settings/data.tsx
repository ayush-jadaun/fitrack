import { Alert } from '@/components/Dialog';
import { useSettings } from '@/hooks/useSettings';
import { createBackup, deleteAllData, exportCsv, restoreBackup } from '@/services/backup';
import { useColors } from '@/components/theme';
import { haptic } from '@/components/motion';
import { Group, RowItem, Screen } from '@/components/ui';

export default function DataSettings() {
  const c = useColors();
  const s = useSettings();
  const fail = (what: string) => (e: unknown) => { haptic.error(); Alert.alert(`${what} failed`, String(e)); };
  const confirm = (title: string, msg: string, run: () => Promise<unknown>) => Alert.alert(title, msg, [
    { text: 'Cancel' }, { text: 'Continue', style: 'destructive', onPress: () => run().catch(fail(title.replace('?', ''))) },
  ]);

  return (
    <Screen>
      <Group title="Backup" footer="One file with everything, photos included. Save it to Drive or Files.">
        <RowItem icon="cloud-download-outline" title="Back up everything" onPress={() => createBackup().catch(fail('Backup'))} />
        <RowItem icon="refresh-outline" title="Restore a backup" sub="Replaces all current data" last
          onPress={() => confirm('Restore backup?', 'All current data will be replaced.', async () => {
            if ((await restoreBackup()) === 'restored') { await s.load(); haptic.success(); Alert.alert('Restored', 'Your data is back.'); }
          })} />
      </Group>
      <Group title="Export CSV" footer="GPX export is on each run's page.">
        {(['workouts', 'nutrition', 'body', 'runs'] as const).map((k, i, a) => (
          <RowItem key={k} icon="document-text-outline" color={c.protein} title={`${k[0].toUpperCase()}${k.slice(1)}`} last={i === a.length - 1}
            onPress={() => exportCsv(k).catch(fail('Export'))} />
        ))}
      </Group>
      <Group title="Danger zone">
        <RowItem icon="trash-outline" color={c.danger} title="Delete all data" sub="Permanent. Make a backup first." last
          onPress={() => confirm('Delete ALL data?', 'This permanently erases everything on this phone.', async () => {
            haptic.heavy();
            await deleteAllData(); await s.load(); Alert.alert('Done', 'All data deleted.');
          })} />
      </Group>
    </Screen>
  );
}
