drop table if exists public.customers;

create table public.customers (
                                  id uuid not null,
                                  created_at timestamp with time zone not null default now(),
                                  email character varying not null,
                                  firstname character varying not null,
                                  lastname character varying not null,
                                  car_registration character varying not null,
                                  notifications_enabled boolean null default false,
                                  updated_at timestamp with time zone not null default now(),
                                  tyres_balance smallint not null default '10'::smallint,
                                  constraint customers_pkey primary key (id),
                                  constraint customers_email_key unique (email),
                                  constraint customers_id_fkey foreign KEY (id) references auth.users (id) on delete CASCADE
) TABLESPACE pg_default;

alter table public.customers enable row level security;

create policy "Customer data is viewable only by authenticated users"
on customers for select to authenticated using ( true );

drop trigger if exists on_auth_user_created on  auth.users;
drop trigger if exists before_auth_user_insert on auth.users;
drop function if exists public.handle_new_user;
drop function if exists public.ensure_user_role;

create function public.ensure_user_role()
    returns trigger
    language plpgsql
security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data is null or new.raw_app_meta_data ->> 'role' is null then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'employee');
  end if;

  return new;
end;
$$;


create function public.handle_new_user()
    returns trigger
    language plpgsql
security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data ->> 'role' = 'customer' then
    if new.raw_user_meta_data ->> 'first_name' is null
       or new.raw_user_meta_data ->> 'last_name' is null
       or new.raw_user_meta_data ->> 'car_registration' is null then
      return new;
    end if;

    insert into public.customers (id, email, car_registration, firstname, lastname)
    values (
      new.id,
      new.email,
      new.raw_user_meta_data ->> 'car_registration',
      new.raw_user_meta_data ->> 'first_name',
      new.raw_user_meta_data ->> 'last_name'
    );
  end if;

  return new;
end;
$$;

-- trigger the function every time a user is created
create trigger before_auth_user_insert
    before insert on auth.users
    for each row execute procedure public.ensure_user_role();

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.handle_new_user();