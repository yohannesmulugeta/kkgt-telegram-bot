create extension if not exists pgcrypto;

create type public.app_role as enum (
  'super_admin',
  'product_manager',
  'salesperson',
  'agronomist',
  'customer_support',
  'read_only_manager'
);

create type public.language_code as enum ('en', 'am', 'om');
create type public.review_status as enum ('draft', 'in_review', 'approved', 'rejected');
create type public.document_type as enum ('label', 'leaflet', 'registration', 'technical_data_sheet', 'other');
create type public.availability_status as enum ('available', 'limited', 'out_of_stock', 'unknown');
create type public.target_type as enum ('weed', 'insect', 'disease', 'seed_treatment', 'other', 'not_sure');
create type public.order_request_status as enum (
  'submitted',
  'under_review',
  'customer_contacted',
  'quotation_sent',
  'confirmed',
  'preparing',
  'ready',
  'delivered',
  'cancelled'
);
create type public.delivery_preference as enum ('delivery', 'pickup');
create type public.contact_method as enum ('telephone', 'telegram', 'email');
create type public.recommendation_status as enum ('submitted', 'under_review', 'matched', 'needs_agronomist', 'responded', 'closed', 'cancelled');
create type public.question_status as enum ('submitted', 'assigned', 'responded', 'closed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  telephone text,
  telegram_user_id bigint unique,
  preferred_language public.language_code not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  key public.app_role primary key,
  name text not null
);

insert into public.roles (key, name) values
  ('super_admin', 'Super Admin'),
  ('product_manager', 'Product Manager'),
  ('salesperson', 'Salesperson'),
  ('agronomist', 'Agronomist'),
  ('customer_support', 'Customer Support'),
  ('read_only_manager', 'Read-only Manager');

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null references public.roles(key),
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  parent_id uuid references public.categories(id),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.category_translations (
  category_id uuid not null references public.categories(id) on delete cascade,
  language public.language_code not null,
  name text not null,
  description text,
  primary key (category_id, language)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id),
  sku text unique,
  slug text not null unique,
  name text not null,
  active_ingredient text,
  formulation text,
  country_of_origin text,
  registration_number text,
  product_purpose text,
  availability public.availability_status not null default 'unknown',
  technical_review_status public.review_status not null default 'draft',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  last_reviewed_at timestamptz,
  is_public boolean not null default false,
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_public_requires_approval check (
    not is_public or (
      technical_review_status = 'approved'
      and approved_by is not null
      and approved_at is not null
      and last_reviewed_at is not null
    )
  )
);

create table public.product_translations (
  product_id uuid not null references public.products(id) on delete cascade,
  language public.language_code not null,
  name text not null,
  product_purpose text,
  application_timing text,
  mixing_information text,
  safety_information text,
  ppe text,
  storage text,
  disposal text,
  primary key (product_id, language)
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.product_pack_sizes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  pack_size numeric(12, 3) not null check (pack_size > 0),
  unit text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  unique (product_id, pack_size, unit)
);

create table public.product_documents (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  document_type public.document_type not null,
  title text not null,
  storage_path text not null,
  source_name text,
  review_status public.review_status not null default 'draft',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint product_documents_approval_check check (
    review_status <> 'approved' or (approved_by is not null and approved_at is not null)
  )
);

alter table public.products
  add column approved_source_document_id uuid references public.product_documents(id);

alter table public.products
  add constraint products_public_requires_source_document check (
    not is_public or approved_source_document_id is not null
  );

create table public.crops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  name_i18n jsonb not null default '{}'::jsonb,
  is_active boolean not null default true
);

create table public.pests (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  name_i18n jsonb not null default '{}'::jsonb,
  is_active boolean not null default true
);

create table public.weeds (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  name_i18n jsonb not null default '{}'::jsonb,
  is_active boolean not null default true
);

create table public.diseases (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  name_i18n jsonb not null default '{}'::jsonb,
  is_active boolean not null default true
);

create table public.product_approved_uses (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  crop_id uuid references public.crops(id),
  target_type public.target_type not null,
  pest_id uuid references public.pests(id),
  weed_id uuid references public.weeds(id),
  disease_id uuid references public.diseases(id),
  application_rate text,
  application_timing text,
  mixing_information text,
  pre_harvest_interval text,
  re_entry_interval text,
  safety_information text,
  source_document_id uuid not null references public.product_documents(id),
  review_status public.review_status not null default 'draft',
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint approved_use_target_check check (
    (target_type = 'insect' and pest_id is not null and weed_id is null and disease_id is null)
    or (target_type = 'weed' and weed_id is not null and pest_id is null and disease_id is null)
    or (target_type = 'disease' and disease_id is not null and pest_id is null and weed_id is null)
    or (target_type in ('seed_treatment', 'other', 'not_sure') and pest_id is null and weed_id is null and disease_id is null)
  ),
  constraint approved_use_review_check check (
    review_status <> 'approved' or (approved_by is not null and approved_at is not null and last_reviewed_at is not null)
  )
);

create table public.technical_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  source_document_id uuid not null references public.product_documents(id),
  status public.review_status not null,
  notes text,
  reviewed_at timestamptz not null default now(),
  constraint technical_reviews_final_status check (status in ('approved', 'rejected'))
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id),
  telegram_user_id bigint unique,
  full_name text not null,
  telephone text not null,
  preferred_language public.language_code not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_profile_or_telegram check (profile_id is not null or telegram_user_id is not null)
);

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  region text not null,
  city_or_town text not null,
  woreda text,
  delivery_address text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create sequence public.order_request_number_seq;

create table public.order_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique,
  customer_id uuid references public.customers(id),
  customer_name text not null,
  telephone text not null,
  company_or_farm_name text,
  region text not null,
  city_or_town text not null,
  woreda text,
  delivery_address text,
  delivery_preference public.delivery_preference not null,
  required_date date,
  preferred_contact_method public.contact_method,
  customer_note text,
  attachment_path text,
  status public.order_request_status not null default 'submitted',
  duplicate_key text,
  telegram_user_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index order_requests_duplicate_key_active_idx
  on public.order_requests (duplicate_key)
  where duplicate_key is not null and status in ('submitted', 'under_review');

create table public.order_request_items (
  id uuid primary key default gen_random_uuid(),
  order_request_id uuid not null references public.order_requests(id) on delete cascade,
  product_id uuid not null references public.products(id),
  pack_size_id uuid references public.product_pack_sizes(id),
  pack_size_label text not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  quantity_unit text not null
);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_request_id uuid not null references public.order_requests(id) on delete cascade,
  from_status public.order_request_status,
  to_status public.order_request_status not null,
  note text,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);

create table public.recommendation_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text unique,
  customer_id uuid references public.customers(id),
  crop_id uuid references public.crops(id),
  crop_text text,
  problem_type public.target_type not null,
  problem_description text not null,
  crop_growth_stage text,
  farm_size numeric(12, 3),
  farm_size_unit text,
  region text,
  woreda text,
  previous_product_used text,
  previous_application_date date,
  urgency text,
  customer_telephone text not null,
  status public.recommendation_status not null default 'submitted',
  telegram_user_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recommendation_attachments (
  id uuid primary key default gen_random_uuid(),
  recommendation_request_id uuid not null references public.recommendation_requests(id) on delete cascade,
  storage_path text not null,
  content_type text,
  uploaded_at timestamptz not null default now()
);

create table public.recommendation_matches (
  id uuid primary key default gen_random_uuid(),
  recommendation_request_id uuid not null references public.recommendation_requests(id) on delete cascade,
  product_id uuid not null references public.products(id),
  approved_use_id uuid not null references public.product_approved_uses(id),
  confidence_score numeric(5, 2) check (confidence_score >= 0 and confidence_score <= 100),
  requires_agronomist_review boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.customer_questions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id),
  product_id uuid references public.products(id),
  customer_name text,
  telephone text,
  question text not null,
  response text,
  status public.question_status not null default 'submitted',
  assigned_to uuid references public.profiles(id),
  telegram_user_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.staff_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_user_id uuid not null references public.profiles(id),
  entity_type text not null,
  entity_id uuid not null,
  assigned_by uuid references public.profiles(id),
  assigned_at timestamptz not null default now()
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  contact_type text not null,
  value text not null,
  is_public boolean not null default true,
  sort_order integer not null default 0
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid references public.profiles(id),
  recipient_telegram_user_id bigint,
  channel text not null,
  subject text,
  body text not null,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.company_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.set_order_request_number()
returns trigger
language plpgsql
as $$
begin
  if new.request_number is null or new.request_number = '' then
    new.request_number = 'AGR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.order_request_number_seq')::text, 5, '0');
  end if;
  return new;
end;
$$;

create or replace function public.validate_product_publication()
returns trigger
language plpgsql
as $$
begin
  if new.is_public then
    if not exists (
      select 1
      from public.product_documents
      where id = new.approved_source_document_id
        and product_id = new.id
        and review_status = 'approved'
        and approved_by is not null
        and approved_at is not null
    ) then
      raise exception 'Public products require an approved source document.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.prevent_source_document_downgrade()
returns trigger
language plpgsql
as $$
begin
  if old.review_status = 'approved' and new.review_status <> 'approved' then
    if exists (
      select 1
      from public.products
      where is_public
        and approved_source_document_id = old.id
    ) or exists (
      select 1
      from public.product_approved_uses
      where review_status = 'approved'
        and source_document_id = old.id
    ) then
      raise exception 'Approved source documents in public use cannot be downgraded.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.validate_approved_use()
returns trigger
language plpgsql
as $$
begin
  if new.review_status = 'approved' and not exists (
    select 1
    from public.product_documents
    where id = new.source_document_id
      and product_id = new.product_id
      and review_status = 'approved'
      and approved_by is not null
      and approved_at is not null
  ) then
    raise exception 'Approved product uses require an approved source document.';
  end if;
  return new;
end;
$$;

create or replace function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = required_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.has_role(public.app_role) from public;
revoke all on function public.is_staff() from public;
grant execute on function public.has_role(public.app_role) to authenticated, service_role;
grant execute on function public.is_staff() to authenticated, service_role;

create trigger profiles_touch_updated_at before update on public.profiles for each row execute function public.touch_updated_at();
create trigger categories_touch_updated_at before update on public.categories for each row execute function public.touch_updated_at();
create trigger products_touch_updated_at before update on public.products for each row execute function public.touch_updated_at();
create trigger product_approved_uses_touch_updated_at before update on public.product_approved_uses for each row execute function public.touch_updated_at();
create trigger customers_touch_updated_at before update on public.customers for each row execute function public.touch_updated_at();
create trigger order_requests_touch_updated_at before update on public.order_requests for each row execute function public.touch_updated_at();
create trigger recommendation_requests_touch_updated_at before update on public.recommendation_requests for each row execute function public.touch_updated_at();
create trigger customer_questions_touch_updated_at before update on public.customer_questions for each row execute function public.touch_updated_at();
create trigger set_order_request_number before insert on public.order_requests for each row execute function public.set_order_request_number();
create trigger validate_product_publication before insert or update on public.products for each row execute function public.validate_product_publication();
create trigger prevent_source_document_downgrade before update on public.product_documents for each row execute function public.prevent_source_document_downgrade();
create trigger validate_approved_use before insert or update on public.product_approved_uses for each row execute function public.validate_approved_use();

create index categories_active_idx on public.categories (is_active, sort_order);
create index products_public_idx on public.products (is_public, technical_review_status, category_id);
create index products_search_idx on public.products using gin (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(active_ingredient, '') || ' ' || coalesce(formulation, '')));
create index product_approved_uses_lookup_idx on public.product_approved_uses (product_id, crop_id, target_type, review_status);
create index order_requests_status_idx on public.order_requests (status, created_at desc);
create index recommendation_requests_status_idx on public.recommendation_requests (status, created_at desc);
create index customer_questions_status_idx on public.customer_questions (status, created_at desc);
create index activity_logs_entity_idx on public.activity_logs (entity_type, entity_id, created_at desc);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('product-documents', 'product-documents', false, 20971520, array['application/pdf']),
  ('order-attachments', 'order-attachments', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('recommendation-attachments', 'recommendation-attachments', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'roles', 'user_roles', 'categories', 'category_translations', 'products',
    'product_translations', 'product_images', 'product_pack_sizes', 'product_documents',
    'crops', 'pests', 'weeds', 'diseases', 'product_approved_uses', 'technical_reviews',
    'customers', 'customer_addresses', 'order_requests', 'order_request_items',
    'order_status_history', 'recommendation_requests', 'recommendation_attachments',
    'recommendation_matches', 'customer_questions', 'staff_assignments', 'contacts',
    'notifications', 'activity_logs', 'company_settings'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
grant select on public.roles, public.categories, public.category_translations, public.products,
  public.product_translations, public.product_images, public.product_pack_sizes,
  public.product_documents, public.crops, public.pests, public.weeds, public.diseases,
  public.product_approved_uses, public.contacts to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create policy "Public can read active categories"
on public.categories for select
to anon, authenticated
using (is_active);

create policy "Public can read category translations"
on public.category_translations for select
to anon, authenticated
using (exists (
  select 1 from public.categories
  where categories.id = category_translations.category_id
    and categories.is_active
));

create policy "Public can read approved products"
on public.products for select
to anon, authenticated
using (
  is_public
  and technical_review_status = 'approved'
  and approved_by is not null
  and approved_at is not null
  and last_reviewed_at is not null
  and approved_source_document_id is not null
);

create policy "Public can read approved product translations"
on public.product_translations for select
to anon, authenticated
using (exists (
  select 1 from public.products
  where products.id = product_translations.product_id
    and products.is_public
    and products.technical_review_status = 'approved'
));

create policy "Public can read approved product images"
on public.product_images for select
to anon, authenticated
using (exists (
  select 1 from public.products
  where products.id = product_images.product_id
    and products.is_public
    and products.technical_review_status = 'approved'
));

create policy "Public can read approved pack sizes"
on public.product_pack_sizes for select
to anon, authenticated
using (
  is_active
  and exists (
    select 1 from public.products
    where products.id = product_pack_sizes.product_id
      and products.is_public
      and products.technical_review_status = 'approved'
  )
);

create policy "Public can read approved product documents"
on public.product_documents for select
to anon, authenticated
using (
  review_status = 'approved'
  and exists (
    select 1 from public.products
    where products.id = product_documents.product_id
      and products.is_public
      and products.technical_review_status = 'approved'
  )
);

create policy "Public can read active crops" on public.crops for select to anon, authenticated using (is_active);
create policy "Public can read active pests" on public.pests for select to anon, authenticated using (is_active);
create policy "Public can read active weeds" on public.weeds for select to anon, authenticated using (is_active);
create policy "Public can read active diseases" on public.diseases for select to anon, authenticated using (is_active);
create policy "Public can read public contacts" on public.contacts for select to anon, authenticated using (is_public);

create policy "Public can read approved uses"
on public.product_approved_uses for select
to anon, authenticated
using (
  review_status = 'approved'
  and exists (
    select 1 from public.products
    where products.id = product_approved_uses.product_id
      and products.is_public
      and products.technical_review_status = 'approved'
  )
);

create policy "Users can read own profile"
on public.profiles for select
to authenticated
using ((select auth.uid()) = id or public.is_staff());

create policy "Users can update own profile"
on public.profiles for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "Staff can read roles" on public.roles for select to authenticated using (public.is_staff());
create policy "Staff can read user roles" on public.user_roles for select to authenticated using (public.is_staff());

create policy "Super admins manage user roles"
on public.user_roles for all
to authenticated
using (public.has_role('super_admin'))
with check (public.has_role('super_admin'));

create policy "Staff manage catalogue tables"
on public.categories for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager'))
with check (public.has_role('super_admin') or public.has_role('product_manager'));

create policy "Staff manage category translations"
on public.category_translations for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager'))
with check (public.has_role('super_admin') or public.has_role('product_manager'));

create policy "Product managers manage products"
on public.products for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));

create policy "Staff can read all products"
on public.products for select to authenticated
using (public.is_staff());

create policy "Product managers manage product translations"
on public.product_translations for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));

create policy "Staff can read all product translations"
on public.product_translations for select to authenticated
using (public.is_staff());

create policy "Product managers manage product images"
on public.product_images for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager'))
with check (public.has_role('super_admin') or public.has_role('product_manager'));

create policy "Staff can read all product images"
on public.product_images for select to authenticated
using (public.is_staff());

create policy "Product managers manage pack sizes"
on public.product_pack_sizes for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager'))
with check (public.has_role('super_admin') or public.has_role('product_manager'));

create policy "Staff can read all pack sizes"
on public.product_pack_sizes for select to authenticated
using (public.is_staff());

create policy "Staff manage product documents"
on public.product_documents for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));

create policy "Staff can read all product documents"
on public.product_documents for select to authenticated
using (public.is_staff());

create policy "Staff manage agronomy lookup tables"
on public.crops for all to authenticated
using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));

create policy "Staff manage pests" on public.pests for all to authenticated using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist')) with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));
create policy "Staff manage weeds" on public.weeds for all to authenticated using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist')) with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));
create policy "Staff manage diseases" on public.diseases for all to authenticated using (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist')) with check (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'));

create policy "Agronomists manage approved uses"
on public.product_approved_uses for all to authenticated
using (public.has_role('super_admin') or public.has_role('agronomist') or public.has_role('product_manager'))
with check (public.has_role('super_admin') or public.has_role('agronomist'));

create policy "Staff can read all approved uses"
on public.product_approved_uses for select to authenticated
using (public.is_staff());

create policy "Agronomists manage technical reviews"
on public.technical_reviews for all to authenticated
using (public.has_role('super_admin') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('agronomist'));

create policy "Staff can read technical reviews"
on public.technical_reviews for select to authenticated
using (public.is_staff());

create policy "Customers can read own customer row"
on public.customers for select to authenticated
using (profile_id = (select auth.uid()) or public.is_staff());

create policy "Staff manage customers"
on public.customers for all to authenticated
using (public.is_staff())
with check (public.is_staff());

create policy "Customers can read own addresses"
on public.customer_addresses for select to authenticated
using (exists (
  select 1 from public.customers
  where customers.id = customer_addresses.customer_id
    and (customers.profile_id = (select auth.uid()) or public.is_staff())
));

create policy "Staff manage customer addresses"
on public.customer_addresses for all to authenticated
using (public.is_staff())
with check (public.is_staff());

create policy "Customers can read own order requests"
on public.order_requests for select to authenticated
using (
  public.is_staff()
  or exists (
    select 1 from public.customers
    where customers.id = order_requests.customer_id
      and customers.profile_id = (select auth.uid())
  )
);

create policy "Sales staff manage order requests"
on public.order_requests for all to authenticated
using (public.has_role('super_admin') or public.has_role('salesperson') or public.has_role('customer_support'))
with check (public.has_role('super_admin') or public.has_role('salesperson') or public.has_role('customer_support'));

create policy "Customers can read own order items"
on public.order_request_items for select to authenticated
using (exists (
  select 1
  from public.order_requests
  left join public.customers on customers.id = order_requests.customer_id
  where order_requests.id = order_request_items.order_request_id
    and (public.is_staff() or customers.profile_id = (select auth.uid()))
));

create policy "Sales staff manage order items"
on public.order_request_items for all to authenticated
using (public.has_role('super_admin') or public.has_role('salesperson') or public.has_role('customer_support') or public.has_role('read_only_manager'))
with check (public.has_role('super_admin') or public.has_role('salesperson') or public.has_role('customer_support'));

create policy "Order history is visible to staff and owners"
on public.order_status_history for select to authenticated
using (public.is_staff() or exists (
  select 1
  from public.order_requests
  join public.customers on customers.id = order_requests.customer_id
  where order_requests.id = order_status_history.order_request_id
    and customers.profile_id = (select auth.uid())
));

create policy "Sales staff writes order history"
on public.order_status_history for insert to authenticated
with check (public.has_role('super_admin') or public.has_role('salesperson') or public.has_role('customer_support'));

create policy "Customers can read own recommendation requests"
on public.recommendation_requests for select to authenticated
using (
  public.is_staff()
  or exists (
    select 1 from public.customers
    where customers.id = recommendation_requests.customer_id
      and customers.profile_id = (select auth.uid())
  )
);

create policy "Agronomy staff manage recommendation requests"
on public.recommendation_requests for all to authenticated
using (public.has_role('super_admin') or public.has_role('agronomist') or public.has_role('customer_support'))
with check (public.has_role('super_admin') or public.has_role('agronomist') or public.has_role('customer_support'));

create policy "Recommendation attachments visible to staff and owners"
on public.recommendation_attachments for select to authenticated
using (public.is_staff() or exists (
  select 1
  from public.recommendation_requests
  join public.customers on customers.id = recommendation_requests.customer_id
  where recommendation_requests.id = recommendation_attachments.recommendation_request_id
    and customers.profile_id = (select auth.uid())
));

create policy "Agronomy staff manage recommendation attachments"
on public.recommendation_attachments for all to authenticated
using (public.has_role('super_admin') or public.has_role('agronomist') or public.has_role('customer_support'))
with check (public.has_role('super_admin') or public.has_role('agronomist') or public.has_role('customer_support'));

create policy "Recommendation matches visible to staff and owners"
on public.recommendation_matches for select to authenticated
using (public.is_staff() or exists (
  select 1
  from public.recommendation_requests
  join public.customers on customers.id = recommendation_requests.customer_id
  where recommendation_requests.id = recommendation_matches.recommendation_request_id
    and customers.profile_id = (select auth.uid())
));

create policy "Agronomists manage recommendation matches"
on public.recommendation_matches for all to authenticated
using (public.has_role('super_admin') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('agronomist'));

create policy "Questions visible to staff and owners"
on public.customer_questions for select to authenticated
using (public.is_staff() or exists (
  select 1 from public.customers
  where customers.id = customer_questions.customer_id
    and customers.profile_id = (select auth.uid())
));

create policy "Support staff manage questions"
on public.customer_questions for all to authenticated
using (public.has_role('super_admin') or public.has_role('customer_support') or public.has_role('agronomist'))
with check (public.has_role('super_admin') or public.has_role('customer_support') or public.has_role('agronomist'));

create policy "Staff manage assignments" on public.staff_assignments for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Super admins manage contacts" on public.contacts for all to authenticated using (public.has_role('super_admin')) with check (public.has_role('super_admin'));
create policy "Users read own notifications" on public.notifications for select to authenticated using (recipient_user_id = (select auth.uid()) or public.is_staff());
create policy "Staff manage notifications" on public.notifications for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "Staff read activity logs" on public.activity_logs for select to authenticated using (public.is_staff());
create policy "Staff write activity logs" on public.activity_logs for insert to authenticated with check (public.is_staff());
create policy "Managers read settings" on public.company_settings for select to authenticated using (public.is_staff());
create policy "Super admins manage settings" on public.company_settings for all to authenticated using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy "Staff read private storage objects"
on storage.objects for select
to authenticated
using (
  bucket_id in ('product-images', 'product-documents', 'order-attachments', 'recommendation-attachments')
  and public.is_staff()
);

create policy "Staff upload managed storage objects"
on storage.objects for insert
to authenticated
with check (
  bucket_id in ('product-images', 'product-documents')
  and (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
);

create policy "Staff update managed storage objects"
on storage.objects for update
to authenticated
using (
  bucket_id in ('product-images', 'product-documents')
  and (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
)
with check (
  bucket_id in ('product-images', 'product-documents')
  and (public.has_role('super_admin') or public.has_role('product_manager') or public.has_role('agronomist'))
);

create policy "Staff upload request attachments"
on storage.objects for insert
to authenticated
with check (
  bucket_id in ('order-attachments', 'recommendation-attachments')
  and public.is_staff()
);
