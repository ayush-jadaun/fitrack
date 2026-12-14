-- FitOS cloud sync. Run once in your Supabase project: Dashboard → SQL Editor → paste → Run.
-- One generic table holds every synced row as JSON. Row Level Security limits each user to their own rows.

create table if not exists public.fitos_rows (
  user_id    uuid    not null default auth.uid() references auth.users on delete cascade,
  tbl        text    not null,
  pk         text    not null,
  data       jsonb,
  deleted    boolean not null default false,
  changed_at bigint  not null,                      -- device clock (ms), used for last-write-wins
  server_at  timestamptz not null default now(),    -- server clock, used as the pull cursor
  primary key (user_id, tbl, pk)
);
create index if not exists fitos_rows_pull on public.fitos_rows (user_id, server_at);

alter table public.fitos_rows enable row level security;
drop policy if exists "own rows" on public.fitos_rows;
create policy "own rows" on public.fitos_rows
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.fitos_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.server_at := now();
  return new;
end $$;
drop trigger if exists fitos_touch on public.fitos_rows;
create trigger fitos_touch before insert or update on public.fitos_rows
  for each row execute function public.fitos_touch();

-- Batch upsert; an older change never overwrites a newer one.
create or replace function public.fitos_push(rows jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.fitos_rows (user_id, tbl, pk, data, deleted, changed_at)
  select auth.uid(), r->>'tbl', r->>'pk', r->'data', coalesce((r->>'deleted')::boolean, false), (r->>'changed_at')::bigint
  from jsonb_array_elements(rows) as r
  on conflict (user_id, tbl, pk) do update
    set data = excluded.data, deleted = excluded.deleted, changed_at = excluded.changed_at
    where excluded.changed_at >= public.fitos_rows.changed_at;
$$;
revoke all on function public.fitos_push(jsonb) from public, anon;
grant execute on function public.fitos_push(jsonb) to authenticated;

-- Shared food catalog (per 100 g). The app pulls rows newer than its cursor on launch (src/services/foodCatalog.ts),
-- so a new food is one INSERT here, no app update. Readable by anyone with the anon key; writes only via the dashboard/SQL.
create table if not exists public.food_catalog (
  id text primary key, name text not null, serving_name text not null default '1 serving', serving_g real not null,
  kcal real not null, protein real not null, carbs real not null, fat real not null, fibre real not null default 0,
  sugar real, sat_fat real, sodium_mg real, source text not null default 'Label', active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.food_catalog enable row level security;
create policy "catalog readable" on public.food_catalog for select to anon, authenticated using (true);
create or replace function public.food_catalog_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger food_catalog_touch before update on public.food_catalog for each row execute function public.food_catalog_touch();
