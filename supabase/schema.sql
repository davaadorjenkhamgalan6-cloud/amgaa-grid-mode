-- ЦГТ (Цахилгааны горимын тооцоолуур) — үүлэн хадгалалт
-- Хэрэглэгч бүр зөвхөн өөрийн өгөгдлийг харна (RLS).
create table if not exists public.cgt_state (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null,
  value      text,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.cgt_state enable row level security;

drop policy if exists "cgt_state own select" on public.cgt_state;
drop policy if exists "cgt_state own insert" on public.cgt_state;
drop policy if exists "cgt_state own update" on public.cgt_state;
drop policy if exists "cgt_state own delete" on public.cgt_state;

create policy "cgt_state own select" on public.cgt_state for select to authenticated using (auth.uid() = user_id);
create policy "cgt_state own insert" on public.cgt_state for insert to authenticated with check (auth.uid() = user_id);
create policy "cgt_state own update" on public.cgt_state for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "cgt_state own delete" on public.cgt_state for delete to authenticated using (auth.uid() = user_id);

-- Номын сан: хувийн bucket, хэрэглэгч бүр зөвхөн өөрийн <user_id>/ хавтас
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cgt-library', 'cgt-library', false, 52428800, array['application/json'])
on conflict (id) do nothing;

drop policy if exists "cgt-library own select" on storage.objects;
drop policy if exists "cgt-library own insert" on storage.objects;
drop policy if exists "cgt-library own update" on storage.objects;
drop policy if exists "cgt-library own delete" on storage.objects;

create policy "cgt-library own select" on storage.objects for select to authenticated
  using (bucket_id = 'cgt-library' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "cgt-library own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'cgt-library' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "cgt-library own update" on storage.objects for update to authenticated
  using (bucket_id = 'cgt-library' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'cgt-library' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "cgt-library own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'cgt-library' and (storage.foldername(name))[1] = auth.uid()::text);
