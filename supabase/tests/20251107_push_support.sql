select plan(14);

begin;

create temporary table tap_assertions (
  seq bigserial primary key,
  pass boolean not null,
  description text not null
);

-- test data setup with service role privileges
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

with u as (
  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at,
    raw_app_meta_data,
    raw_user_meta_data
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    'customer@example.com',
    'hashed-password',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"first_name":"Test","last_name":"User","car_registration":"TEST123"}'
  )
  returning id
)
insert into public.customers (id, email, firstname, lastname, car_registration, notifications_enabled)
select id, 'customer@example.com', 'Test', 'User', 'TEST123', true from u;

with u as (
  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at,
    raw_app_meta_data,
    raw_user_meta_data
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    'other@example.com',
    'hashed-password',
    now(),
    now(),
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"first_name":"Other","last_name":"User","car_registration":"OTHER123"}'
  )
  returning id
)
insert into public.customers (id, email, firstname, lastname, car_registration, notifications_enabled)
select id, 'other@example.com', 'Other', 'User', 'OTHER123', true from u;

do $$
declare
  _customer_id uuid;
  _other_customer_id uuid;
  _token_id uuid;
  _original_updated_at timestamptz;
  _new_updated_at timestamptz;
  _fetched_delta int;
  _duplicate_token_sql text;
  _cross_customer_insert_sql text;
  _duplicate_token_ok boolean := false;
  _cross_customer_insert_ok boolean := false;
  _service_role_count integer;
  _other_customer_can_view boolean := true;
begin
  select id into _customer_id from public.customers where email = 'customer@example.com';
  select id into _other_customer_id from public.customers where email = 'other@example.com';

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', _customer_id::text, 'role', 'authenticated')::text,
    true
  );

  insert into public.customer_device_tokens (customer_id, expo_push_token, platform)
  values (_customer_id, 'ExponentPushToken[cust]', 'ios')
  returning id, updated_at into _token_id, _original_updated_at;

  insert into tap_assertions(pass, description)
  values (
    exists(select 1 from public.customer_device_tokens where id = _token_id),
    'authenticated customer can view own device token'
  );

  perform pg_sleep(0.1);
  update public.customer_device_tokens
  set app_version = '1.0.1'
  where id = _token_id
  returning updated_at into _new_updated_at;

  insert into tap_assertions(pass, description)
  values (
    _new_updated_at > _original_updated_at,
    'device token update bumps updated_at'
  );

  _duplicate_token_sql := format(
    $sql$
      insert into public.customer_device_tokens (customer_id, expo_push_token)
      values (%L, %L)
    $sql$,
    _customer_id,
    'ExponentPushToken[cust]'
  );

  begin
    execute _duplicate_token_sql;
  exception
    when unique_violation then
      _duplicate_token_ok := true;
  end;

  insert into tap_assertions(pass, description)
  values (
    _duplicate_token_ok,
    'duplicate device token insert raises unique violation'
  );

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', _other_customer_id::text, 'role', 'authenticated')::text,
    true
  );

  _cross_customer_insert_sql := format(
    $sql$
      insert into public.customer_device_tokens (customer_id, expo_push_token)
      values (%L, %L)
    $sql$,
    _customer_id,
    'ExponentPushToken[invalid]'
  );

  begin
    execute _cross_customer_insert_sql;
  exception
    when insufficient_privilege then
      _cross_customer_insert_ok := true;
  end;

  insert into tap_assertions(pass, description)
  values (
    _cross_customer_insert_ok,
    'cross-customer device token insert blocked by RLS'
  );

  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  select count(*) into _service_role_count from public.customer_device_tokens;

  insert into tap_assertions(pass, description)
  values (
    _service_role_count >= 1,
    'service role can list device tokens'
  );

  insert into public.tyre_transactions (customer_id, delta, reason, metadata)
  values (_customer_id, 5, 'test-credit', '{"source":"test"}');

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', _customer_id::text, 'role', 'authenticated')::text,
    true
  );

  select delta into _fetched_delta from public.tyre_transactions where customer_id = _customer_id;

  insert into tap_assertions(pass, description)
  values (
    _fetched_delta = 5,
    'owner sees tyre transaction delta'
  );

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', _other_customer_id::text, 'role', 'authenticated')::text,
    true
  );

  execute 'set local role authenticated';

  select exists(
    select 1 from public.tyre_transactions where customer_id = _customer_id
  )
  into _other_customer_can_view;

  execute 'reset role';

  insert into tap_assertions(pass, description)
  values (
    not _other_customer_can_view,
    'other customer cannot access foreign tyre transactions'
  );
end;
$$;

do $$
declare
  _customer_id uuid;
  _initial_balance integer;
  _initial_updated_at timestamptz;
  _new_balance integer;
  _new_updated_at timestamptz;
  _tx_count integer;
  _zero_delta_ok boolean := false;
  _missing_customer_ok boolean := false;
begin
  select id, tyres_balance, updated_at
  into _customer_id, _initial_balance, _initial_updated_at
  from public.customers
  where email = 'customer@example.com';

  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  select tyres_balance, updated_at
  into _new_balance, _new_updated_at
  from public.adjust_customer_tyres(
    _customer_id,
    5,
    'admin-credit',
    null,
    '{"source":"test"}'
  );

  insert into tap_assertions(pass, description)
  values (
    _new_balance = greatest(0, _initial_balance + 5),
    'tyre balance increases by credited amount'
  );

  insert into tap_assertions(pass, description)
  values (
    _new_updated_at > _initial_updated_at,
    'customers.updated_at refreshed after credit adjustment'
  );

  select count(*) into _tx_count
  from public.tyre_transactions
  where customer_id = _customer_id
    and delta = 5
    and reason = 'admin-credit';

  insert into tap_assertions(pass, description)
  values (
    _tx_count = 1,
    'tyre transaction stored for admin credit'
  );

  select tyres_balance, updated_at
  into _initial_balance, _initial_updated_at
  from public.customers
  where id = _customer_id;

  select tyres_balance, updated_at
  into _new_balance, _new_updated_at
  from public.adjust_customer_tyres(
    _customer_id,
    -999,
    'admin-debit',
    null,
    null
  );

  insert into tap_assertions(pass, description)
  values (
    _new_balance = 0,
    'tyre balance floors at zero after large debit'
  );

  insert into tap_assertions(pass, description)
  values (
    _new_updated_at > _initial_updated_at,
    'customers.updated_at refreshed after debit adjustment'
  );

  begin
    perform public.adjust_customer_tyres(_customer_id, 0, 'invalid', null, null);
  exception
    when others then
      _zero_delta_ok := position('delta must not be zero' in sqlerrm) > 0;
  end;

  insert into tap_assertions(pass, description)
  values (
    _zero_delta_ok,
    'zero delta adjustments are rejected'
  );

  begin
    perform public.adjust_customer_tyres(gen_random_uuid(), 5, 'missing', null, null);
  exception
    when others then
      _missing_customer_ok := position('customer not found' in sqlerrm) > 0;
  end;

  insert into tap_assertions(pass, description)
  values (
    _missing_customer_ok,
    'adjusting tyres for missing customer raises error'
  );
end;
$$;

select extensions.ok(pass, description)
from tap_assertions
order by seq;

select * from extensions.finish();

rollback;
