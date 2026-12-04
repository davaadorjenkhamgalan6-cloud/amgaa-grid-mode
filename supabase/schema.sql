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
