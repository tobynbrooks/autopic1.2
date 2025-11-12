set check_function_bodies = off;

drop trigger if exists customers_set_updated_at on public.customers;

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute procedure public.tg__set_updated_at();

create or replace function public.adjust_customer_tyres(
  p_customer_id uuid,
  p_delta integer,
  p_reason text,
  p_admin_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns table (
  customer_id uuid,
  tyres_balance integer,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customers%rowtype;
  v_new_balance integer;
  v_updated_at timestamptz;
begin
  if p_customer_id is null then
    raise exception using message = 'customer_id is required';
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception using message = 'reason is required';
  end if;

  if coalesce(p_delta, 0) = 0 then
    raise exception using message = 'delta must not be zero';
  end if;

  select *
  into v_customer
  from public.customers
  where id = p_customer_id
  for update;

  if not found then
    raise exception using message = 'customer not found';
  end if;

  update public.customers
  set tyres_balance = greatest(0, v_customer.tyres_balance + p_delta)
  where id = p_customer_id
  returning public.customers.tyres_balance, public.customers.updated_at
  into v_new_balance, v_updated_at;

  insert into public.tyre_transactions (
    customer_id,
    delta,
    reason,
    added_by_admin_id,
    metadata
  )
  values (
    p_customer_id,
    p_delta,
    p_reason,
    p_admin_id,
    coalesce(p_metadata, '{}'::jsonb)
  );

  return query
  select p_customer_id, v_new_balance, v_updated_at;
end;
$$;

grant execute on function public.adjust_customer_tyres(uuid, integer, text, uuid, jsonb) to service_role;
