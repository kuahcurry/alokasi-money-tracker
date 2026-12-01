-- Run this once in your Supabase SQL Editor to enable optional Cloud Sync for Alokasi.

create table if not exists public.alokasi_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.alokasi_snapshots enable row level security;

create policy "Users can manage own snapshots"
  on public.alokasi_snapshots
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
