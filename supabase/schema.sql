-- Run this SQL in your Supabase project's SQL Editor before deploying to Vercel.

create extension if not exists pgcrypto;

create table if not exists public.hackathons (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'),
  admin_key_hash text not null,
  config jsonb not null,
  next_pass_number integer not null default 1001 check (next_pass_number >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.issued_passes (
  id uuid primary key default gen_random_uuid(),
  hackathon_slug text not null references public.hackathons(slug) on delete cascade,
  pass_id text not null,
  holder_name text not null,
  role text not null,
  city text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_issued_passes_slug_created
  on public.issued_passes (hackathon_slug, created_at desc);

create index if not exists idx_issued_passes_slug_pass_id
  on public.issued_passes (hackathon_slug, pass_id);

-- Lock down direct anon access: all reads/writes go through Vercel serverless functions
-- using SUPABASE_SERVICE_ROLE_KEY so admin_key_hash is never exposed to browsers.
alter table public.hackathons enable row level security;
alter table public.issued_passes enable row level security;

-- Atomic Pass ID allocation RPC so concurrent downloads never collide.
create or replace function public.allocate_next_pass_id(
  p_slug text,
  p_prefix text default 'HT-S1',
  p_holder_name text default null,
  p_role text default null,
  p_city text default null
)
returns table (
  current_number integer,
  next_number integer,
  pass_id text,
  next_pass_id text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_curr integer;
  v_next integer;
  v_clean_prefix text;
  v_pass_id text;
  v_next_pass_id text;
begin
  update public.hackathons
  set next_pass_number = public.hackathons.next_pass_number + 1,
      updated_at = now()
  where slug = p_slug
  returning public.hackathons.next_pass_number - 1, public.hackathons.next_pass_number
  into v_curr, v_next;

  if not found then
    raise exception 'Hackathon slug % not found', p_slug using errcode = 'P0002';
  end if;

  v_clean_prefix := regexp_replace(coalesce(nullif(trim(p_prefix), ''), 'HT-S1'), '-+$', '');
  v_pass_id := v_clean_prefix || '-' || lpad(v_curr::text, 4, '0');
  v_next_pass_id := v_clean_prefix || '-' || lpad(v_next::text, 4, '0');

  if p_holder_name is not null and length(trim(p_holder_name)) > 0 then
    insert into public.issued_passes (hackathon_slug, pass_id, holder_name, role, city)
    values (
      p_slug,
      v_pass_id,
      left(trim(p_holder_name), 120),
      left(coalesce(nullif(trim(p_role), ''), 'Hackathon Builder'), 80),
      left(coalesce(nullif(trim(p_city), ''), 'Default'), 80)
    );
  end if;

  return query select v_curr, v_next, v_pass_id, v_next_pass_id;
end;
$$;

-- Explicitly lock tables/RPC away from browser roles and grant access to service_role
-- (required when "Grant API access to new tables automatically" is unchecked).
revoke all on table public.hackathons from anon, authenticated;
revoke all on table public.issued_passes from anon, authenticated;
revoke all on function public.allocate_next_pass_id(text, text, text, text, text) from public, anon, authenticated;

grant select, insert, update, delete on table public.hackathons to service_role;
grant select, insert, update, delete on table public.issued_passes to service_role;
grant execute on function public.allocate_next_pass_id(text, text, text, text, text) to service_role;

notify pgrst, 'reload schema';
