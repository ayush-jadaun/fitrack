import { Alert } from '@/components/Dialog';
import { useSettings } from '@/hooks/useSettings';
import { createBackup, deleteAllData, exportCsv, restoreBackup } from '@/services/backup';
import { useColors } from '@/components/theme';
import { Card, RowItem, Screen, T } from '@/components/ui';

export default function DataSettings() {
  const c = useColors();
  const s = useSettings();
  const confirm = (title: string, msg: string, run: () => Promise<unknown>) => Alert.alert(title, msg, [
    { text: 'Cancel' }, { text: 'Continue', style: 'destructive', onPress: () => run().catch((e) => Alert.alert('Failed', String(e))) },
  ]);
  const fail = (what: string) => (e: unknown) => Alert.alert(`${what} failed`, String(e));

  return (
    <Screen>
      <Card style={{ paddingVertical: 4 }}>
        <RowItem icon="cloud-download-outline" title="Back up everything" sub="One file incl. photos. Save it to Drive or Files." onPress={() => createBackup().catch(fail('Backup'))} />
        <RowItem icon="refresh-outline" title="Restore a backup" sub="Replaces all current data" last
          onPress={() => confirm('Restore backup?', 'All current data will be replaced.', async () => {
            if ((await restoreBackup()) === 'restored') { await s.load(); Alert.alert('Restored', 'Your data is back.'); }
          })} />
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        {(['workouts', 'nutrition', 'body', 'runs'] as const).map((k, i, a) => (
          <RowItem key={k} icon="document-text-outline" color={c.protein} title={`Export ${k}`} sub="CSV spreadsheet" last={i === a.length - 1}
            onPress={() => exportCsv(k).catch(fail('Export'))} />
        ))}
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        <RowItem icon="trash-outline" color={c.danger} title="Delete all data" sub="Permanent. Make a backup first." last
          onPress={() => confirm('Delete ALL data?', 'This permanently erases everything on this phone.', async () => {
            await deleteAllData(); await s.load(); Alert.alert('Done', 'All data deleted.');
          })} />
      </Card>
      <T v="small" style={{ textAlign: 'center' }}>GPX export is on each run's page.</T>
    </Screen>
  );
}
