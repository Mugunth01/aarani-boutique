-- Aarani Boutique: store content, customers, orders and admin access.
-- Public visitors read active content and place orders through place_order();
-- everything else needs a signed-in user whose app_metadata.role is 'admin'.

create or replace function public.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

create table public.products (
  id text primary key,
  type text not null,
  g text not null check (g in ('w','m')),
  col text not null,
  name text not null,
  fabric text default '',
  colour text default '',
  hex text default '#c8b9a8',
  rent int not null check (rent >= 0),
  buy int not null check (buy >= 0),
  tags text[] not null default '{}',
  weave text default '',
  img text not null,
  video text,
  photo boolean not null default false,
  credit jsonb,
  stock int not null default 8 check (stock >= 0),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  title text not null,
  body text default '',
  pct int not null default 10 check (pct between 0 and 90),
  min_total int not null default 0,
  img text,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  collection text not null default 'wedding',
  name text not null,
  title text[] not null default '{}',
  line text default '',
  cta text default 'Explore the edit',
  img text,
  video text,
  video_m text,
  worn text[] not null default '{}',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.reels (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  caption text default '',
  video text,
  poster text,
  instagram_url text,
  product_id text references public.products(id) on delete set null,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (video is not null or instagram_url is not null)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  author text not null check (char_length(author) between 1 and 60),
  rating int not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 1 and 800),
  source text not null default 'site' check (source in ('site','google')),
  external_id text unique,
  product_id text references public.products(id) on delete set null,
  avatar text,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  q text not null,
  a text not null,
  active boolean not null default true,
  sort int not null default 0
);

create table public.settings (
  key text primary key,
  value jsonb not null
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text,
  gender text check (gender in ('Woman','Man','Other','Prefer not to say')),
  age_group text check (age_group in ('Under 18','18-24','25-34','35-44','45-54','55+')),
  city text default 'Chennai',
  created_at timestamptz not null default now()
);

create sequence public.order_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  customer_id uuid not null references public.customers(id) on delete cascade,
  items jsonb not null,
  subtotal int not null,
  discount int not null default 0,
  tax int not null default 0,
  total int not null,
  offer_code text,
  status text not null default 'placed' check (status in ('placed','confirmed','fitting','ready','delivered','returned','cancelled')),
  channel text not null default 'website',
  created_at timestamptz not null default now()
);
create index orders_created_idx on public.orders (created_at desc);
create index orders_customer_idx on public.orders (customer_id);
create index reels_product_idx on public.reviews (product_id);
create index reels_product_idx2 on public.reels (product_id);

-- Row level security
do $$
declare t text;
begin
  foreach t in array array['products','offers','banners','reels','reviews','faqs','settings','customers','orders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s admin all" on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t, t);
  end loop;
end $$;

create policy "products public read" on public.products for select to anon using (active);
create policy "offers public read" on public.offers for select to anon
  using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy "banners public read" on public.banners for select to anon using (active);
create policy "reels public read" on public.reels for select to anon using (active);
create policy "faqs public read" on public.faqs for select to anon using (active);
create policy "settings public read" on public.settings for select to anon using (true);
create policy "reviews public read" on public.reviews for select to anon using (approved);
-- visitors may leave a review; it waits for admin approval
create policy "reviews public submit" on public.reviews for insert to anon
  with check (approved = false and source = 'site' and external_id is null);

-- Placing an order: prices, stock and offers come from the database, never the browser.
create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c jsonb := p -> 'customer';
  v_phone text := regexp_replace(coalesce(c ->> 'phone', ''), '\D', '', 'g');
  v_name text := btrim(coalesce(c ->> 'name', ''));
  v_email text := nullif(btrim(coalesce(c ->> 'email', '')), '');
  v_cust uuid;
  it jsonb;
  pr public.products%rowtype;
  v_qty int; v_mode text; v_price int;
  v_lines jsonb := '[]';
  v_sub int := 0; v_disc int := 0; v_tax int; v_total int;
  v_offer public.offers%rowtype;
  v_code text := upper(nullif(btrim(coalesce(p ->> 'offer_code', '')), ''));
  v_num text; v_created timestamptz;
begin
  if char_length(v_name) not between 2 and 60 then raise exception 'Please enter your name.'; end if;
  if char_length(v_phone) not between 10 and 13 then raise exception 'Please enter a valid phone number.'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email address does not look right.'; end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') not between 1 and 20 then raise exception 'Your bag is empty.'; end if;

  for it in select * from jsonb_array_elements(p -> 'items') loop
    v_qty := greatest(1, least(10, coalesce((it ->> 'qty')::int, 1)));
    v_mode := case when it ->> 'mode' = 'buy' then 'buy' else 'rent' end;
    select * into pr from public.products where id = it ->> 'id' and active for update;
    if not found then raise exception 'One piece in your bag is no longer available.'; end if;
    if pr.stock < v_qty then raise exception '% has only % left.', pr.name, pr.stock; end if;
    update public.products set stock = stock - v_qty where id = pr.id;
    v_price := case when v_mode = 'buy' then pr.buy else pr.rent end;
    v_sub := v_sub + v_price * v_qty;
    v_lines := v_lines || jsonb_build_object('id', pr.id, 'name', pr.name, 'type', pr.type, 'img', pr.img,
      'mode', v_mode, 'size', left(coalesce(it ->> 'size', 'M'), 6), 'qty', v_qty, 'price', v_price, 'amount', v_price * v_qty);
  end loop;

  if v_code is not null then
    select * into v_offer from public.offers where upper(code) = v_code and active
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now());
    if not found then raise exception 'Offer code % is not valid.', v_code; end if;
    if v_sub < v_offer.min_total then raise exception 'Offer % needs a bag of at least Rs %.', v_code, v_offer.min_total; end if;
    v_disc := round(v_sub * v_offer.pct / 100.0);
  end if;
  v_tax := round((v_sub - v_disc) * 0.05);
  v_total := v_sub - v_disc + v_tax;

  insert into public.customers (name, phone, email, gender, age_group)
  values (v_name, v_phone, v_email, nullif(c ->> 'gender', ''), nullif(c ->> 'age_group', ''))
  on conflict (phone) do update set name = excluded.name,
    email = coalesce(excluded.email, public.customers.email),
    gender = coalesce(excluded.gender, public.customers.gender),
    age_group = coalesce(excluded.age_group, public.customers.age_group)
  returning id into v_cust;

  v_num := 'AAR-' || nextval('public.order_seq');
  insert into public.orders (number, customer_id, items, subtotal, discount, tax, total, offer_code)
  values (v_num, v_cust, v_lines, v_sub, v_disc, v_tax, v_total, v_code)
  returning created_at into v_created;

  return jsonb_build_object('number', v_num, 'created_at', v_created, 'items', v_lines,
    'subtotal', v_sub, 'discount', v_disc, 'tax', v_tax, 'total', v_total, 'offer_code', v_code,
    'customer', jsonb_build_object('name', v_name, 'phone', v_phone, 'email', v_email,
      'gender', c ->> 'gender', 'age_group', c ->> 'age_group'));
end $$;
revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;

-- Admin-only access to private keys in app_config (e.g. the Google Places key for review sync)
create or replace function public.admin_get_config(k text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if k not in ('google_places_key','google_place_id') then raise exception 'unknown key'; end if;
  return (select value from public.app_config where key = k);
end $$;
create or replace function public.admin_set_config(k text, v text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if k not in ('google_places_key','google_place_id') then raise exception 'unknown key'; end if;
  insert into public.app_config (key, value) values (k, v) on conflict (key) do update set value = excluded.value;
end $$;
revoke all on function public.admin_get_config(text) from public, anon;
revoke all on function public.admin_set_config(text, text) from public, anon;
grant execute on function public.admin_get_config(text) to authenticated;
grant execute on function public.admin_set_config(text, text) to authenticated;

-- Media bucket: public to read, admin to write
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 104857600,
  array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do nothing;
create policy "media admin insert" on storage.objects for insert to authenticated with check (bucket_id = 'media' and (select public.is_admin()));
create policy "media admin update" on storage.objects for update to authenticated using (bucket_id = 'media' and (select public.is_admin()));
create policy "media admin delete" on storage.objects for delete to authenticated using (bucket_id = 'media' and (select public.is_admin()));
