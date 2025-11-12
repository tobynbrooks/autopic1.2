set check_function_bodies = off;

create extension if not exists "pgcrypto";

create or replace function public.tg__set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

create or replace function public.ensure_customer_access(p_customer_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := auth.role();
  v_uid uuid := auth.uid();
begin
  if v_role = 'service_role' then
    return true;
  end if;

  if v_uid is null then
    return false;
  end if;

  return v_uid = p_customer_id;
end;
$$;

create or replace function public.ensure_customer_device_token_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.ensure_customer_access(new.customer_id) then
    raise exception using
      errcode = '42501',
      message = 'Cross-customer writes are not permitted';
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'customer_device_tokens_customer_id_fkey') then
    create table if not exists public.customer_device_tokens (
      id uuid primary key default gen_random_uuid(),
      customer_id uuid not null references public.customers(id) on delete cascade,
      expo_push_token text not null unique,
      platform text check (platform in ('ios', 'android', 'web', 'unknown')) default 'unknown',
      app_version text,
      last_seen_at timestamptz default now(),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
  end if;
end $$;

create index if not exists customer_device_tokens_customer_id_idx
  on public.customer_device_tokens (customer_id);

drop trigger if exists customer_device_tokens_set_updated_at on public.customer_device_tokens;

create trigger customer_device_tokens_set_updated_at
  before update on public.customer_device_tokens
  for each row execute procedure public.tg__set_updated_at();

drop trigger if exists ensure_customer_device_token_owner on public.customer_device_tokens;

create trigger ensure_customer_device_token_owner
  before insert or update on public.customer_device_tokens
  for each row execute procedure public.ensure_customer_device_token_owner();

alter table public.customer_device_tokens enable row level security;
alter table public.customer_device_tokens force row level security;

drop policy if exists "Customers manage their device tokens" on public.customer_device_tokens;
create policy "Customers manage their device tokens"
  on public.customer_device_tokens
  as restrictive
  for all
  to authenticated
  using (public.ensure_customer_access(customer_id))
  with check (public.ensure_customer_access(customer_id));

drop policy if exists "Service role can manage device tokens" on public.customer_device_tokens;
create policy "Service role can manage device tokens"
  on public.customer_device_tokens
  for all
  to service_role
  using (true)
  with check (true);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tyre_transactions_customer_id_fkey') then
    create table if not exists public.tyre_transactions (
      id uuid primary key default gen_random_uuid(),
      customer_id uuid not null references public.customers(id) on delete cascade,
      delta integer not null,
      reason text not null,
      added_by_admin_id uuid references auth.users(id),
      metadata jsonb,
      created_at timestamptz not null default now()
    );
  end if;
end $$;

drop trigger if exists tyre_transactions_set_updated_at on public.tyre_transactions;

create index if not exists tyre_transactions_customer_id_idx
  on public.tyre_transactions (customer_id);

alter table public.tyre_transactions enable row level security;
alter table public.tyre_transactions force row level security;

drop policy if exists "Customers can view their tyre transactions" on public.tyre_transactions;
create policy "Customers can view their tyre transactions"
  on public.tyre_transactions
  as restrictive
  for select
  to authenticated
  using (public.ensure_customer_access(customer_id));

drop policy if exists "Service role can view tyre transactions" on public.tyre_transactions;
create policy "Service role can view tyre transactions"
  on public.tyre_transactions
  for select
  to service_role
  using (true);
