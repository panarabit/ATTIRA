begin;
create extension if not exists btree_gist;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.attira_role as enum ('advisor','sales','tailor','inventory','logistics','quality','admin','manager');
create type public.attira_mode as enum ('rent','buy');
create type public.attira_booking_state as enum ('hold','confirmed','canceled','returned');
create table public.attira_staff (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.attira_role not null,
  primary key (user_id, role)
);
create function private.attira_staff_has(allowed public.attira_role[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(
    select 1 from public.attira_staff
    where user_id = (select auth.uid()) and (role = 'admin' or role = any(allowed))
  );
$$;
revoke all on function private.attira_staff_has(public.attira_role[]) from public;
grant execute on function private.attira_staff_has(public.attira_role[]) to authenticated;

create table public.attira_profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 70),
  created_at timestamptz not null default now()
);
create table public.attira_measurements (
  profile_id uuid primary key references public.attira_profiles on delete cascade,
  measures jsonb not null check (jsonb_typeof(measures) = 'object' and measures <> '{}'::jsonb),
  consented_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.attira_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  category text not null check (category in ('Mujer','Hombre','Accesorios')),
  collection text not null check (collection in ('Essential','Signature','Premium')),
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.attira_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.attira_products on delete restrict,
  sku text not null unique,
  size text not null,
  color text not null,
  measures jsonb not null default '{}'::jsonb check (jsonb_typeof(measures) = 'object'),
  sale_price_minor integer check (sale_price_minor >= 0),
  rent_price_minor integer check (rent_price_minor >= 0),
  unique (product_id, size, color)
);
create table public.attira_units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  variant_id uuid not null references public.attira_variants on delete restrict,
  mode public.attira_mode not null,
  state text not null check (state in ('Disponible','Reservada','En preparación','En ajuste','En alquiler','Pendiente de devolución','En inspección','En limpieza','En reparación','Fuera de servicio','Retirada','Vendida')),
  quality_approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index attira_units_stock on public.attira_units(variant_id,mode,state,quality_approved);
create table public.attira_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users on delete set null,
  request_id uuid not null,
  begins_on date not null,
  ends_on date not null,
  state public.attira_booking_state not null,
  expires_at timestamptz,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  created_at timestamptz not null default now(),
  unique (owner_id,request_id),
  check (begins_on <= ends_on),
  check (state <> 'hold' or expires_at is not null)
);
create index attira_reservations_by_owner on public.attira_reservations(owner_id,created_at desc);
create table public.attira_occupancy (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.attira_units on delete restrict,
  reservation_id uuid references public.attira_reservations on delete restrict,
  period daterange not null check (not isempty(period) and not lower_inf(period) and not upper_inf(period)),
  price_minor integer not null default 0 check (price_minor >= 0),
  active boolean not null default true,
  reason text not null,
  unique (reservation_id,unit_id),
  exclude using gist (unit_id with =, period with &&) where (active)
);
create index attira_occupancy_reservation on public.attira_occupancy(reservation_id);

alter table public.attira_staff enable row level security;
alter table public.attira_profiles enable row level security;
alter table public.attira_measurements enable row level security;
alter table public.attira_products enable row level security;
alter table public.attira_variants enable row level security;
alter table public.attira_units enable row level security;
alter table public.attira_reservations enable row level security;
alter table public.attira_occupancy enable row level security;
revoke all on public.attira_staff, public.attira_profiles, public.attira_measurements, public.attira_products, public.attira_variants, public.attira_units, public.attira_reservations, public.attira_occupancy from public,anon,authenticated;

grant select on public.attira_products,public.attira_variants to anon,authenticated;
grant select on public.attira_staff,public.attira_units,public.attira_reservations,public.attira_occupancy to authenticated;
grant select,insert,update,delete on public.attira_profiles,public.attira_measurements to authenticated;
create policy view_own_roles on public.attira_staff for select to authenticated using (user_id=(select auth.uid()));
create policy own_profile on public.attira_profiles to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy own_measurements on public.attira_measurements to authenticated using (profile_id=(select auth.uid())) with check (profile_id=(select auth.uid()));
create policy public_products on public.attira_products for select to anon,authenticated using (active);
create policy public_variants on public.attira_variants for select to anon,authenticated using (
  exists(select 1 from public.attira_products p where p.id=product_id and p.active)
);
create policy staff_units on public.attira_units for select to authenticated using (private.attira_staff_has(array['inventory','quality','logistics','sales']::public.attira_role[]));
create policy view_own_reservations on public.attira_reservations for select to authenticated using (
  owner_id=(select auth.uid()) or private.attira_staff_has(array['sales','logistics']::public.attira_role[])
);
create policy view_reservation_items on public.attira_occupancy for select to authenticated using (
  private.attira_staff_has(array['inventory','quality','logistics','sales']::public.attira_role[])
  or exists(select 1 from public.attira_reservations r where r.id=reservation_id and r.owner_id=(select auth.uid()))
);

-- The hold is an inventory primitive. Final confirmation belongs to a trusted payment/operations service.
create function public.attira_hold_rental(p_request uuid,p_variants uuid[],p_begin date,p_end date)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  customer uuid := auth.uid();
  booking uuid;
  local_today date := (now() at time zone 'America/Santo_Domingo')::date;
  wanted daterange;
  selected_variant uuid;
  selected_unit uuid;
  amount integer;
  subtotal bigint := 0;
begin
  if customer is null then raise exception 'Autenticación requerida'; end if;
  if p_request is null or cardinality(p_variants) is null or cardinality(p_variants) not between 1 and 8
    or array_position(p_variants,null) is not null
    or p_begin is null or p_end is null or not isfinite(p_begin) or not isfinite(p_end)
    or p_begin < local_today or p_begin > local_today+365 or p_end < p_begin or p_end-p_begin > 30
  then raise exception 'Selección o período inválidos'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(customer::text, 0));
  with expired as (
    update public.attira_reservations r
      set state='canceled'
      where r.owner_id=customer and r.state='hold' and r.expires_at<=now()
      returning r.id
  )
  update public.attira_occupancy o set active=false from expired where o.reservation_id=expired.id;
  select id into booking from public.attira_reservations where owner_id=customer and request_id=p_request;
  if found then return booking; end if;
  if (select count(*) from public.attira_reservations where owner_id=customer and state='hold') >= 3
    then raise exception 'Demasiadas preselecciones activas'; end if;
  wanted := daterange(p_begin-1,p_end+2,'[)');
  insert into public.attira_reservations(owner_id,request_id,begins_on,ends_on,state,expires_at)
    values(customer,p_request,p_begin,p_end,'hold',now()+interval '15 minutes') returning id into booking;
  for selected_variant in select unnest(p_variants) order by 1 loop
    selected_unit:=null;
    select u.id,v.rent_price_minor into selected_unit,amount
      from public.attira_units u
      join public.attira_variants v on v.id=u.variant_id
      join public.attira_products p on p.id=v.product_id
      where u.variant_id=selected_variant and u.mode='rent' and u.quality_approved
        and u.state in ('Disponible','Reservada','En preparación','En alquiler') and p.active and v.rent_price_minor is not null
        and not exists (
          select 1 from public.attira_occupancy o left join public.attira_reservations r on r.id=o.reservation_id
            where o.unit_id=u.id and o.active and o.period && wanted
              and (r.id is null or r.state<>'hold' or r.expires_at>now())
        )
      order by u.id for update of u skip locked limit 1;
    if selected_unit is null then raise exception 'Inventario no disponible'; end if;
    update public.attira_occupancy o set active=false
      from public.attira_reservations r
      where o.unit_id=selected_unit and o.reservation_id=r.id and r.state='hold' and r.expires_at<=now();
    insert into public.attira_occupancy(unit_id,reservation_id,period,reason,price_minor)
      values(selected_unit,booking,wanted,'Reserva temporal',amount);
    subtotal:=subtotal+amount;
  end loop;
  update public.attira_reservations set subtotal_minor=subtotal where id=booking;
  return booking;
end;
$$;
revoke all on function public.attira_hold_rental(uuid,uuid[],date,date) from public,anon,authenticated;
grant execute on function public.attira_hold_rental(uuid,uuid[],date,date) to authenticated;
commit;
