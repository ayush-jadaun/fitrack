import { latestValue } from '@/database/repositories/body';
import { listWorkouts } from '@/database/repositories/workouts';
import { useQuery } from '@/hooks/useQuery';
import { Loading, Screen, T } from '@/components/ui';
import { WorkoutRow } from '@/components/WorkoutRow';

/** Every finished workout, newest first. */
export default function History() {
  const { data } = useQuery(async () => ({ list: await listWorkouts(1000), kg: await latestValue('weight') }));
  if (!data) return <Loading />;
  return (
    <Screen>
      <T v="small">{`${data.list.length} WORKOUT${data.list.length === 1 ? '' : 'S'}`}</T>
      {data.list.map((w) => <WorkoutRow key={w.id} w={w} kg={data.kg} />)}
    </Screen>
  );
}
