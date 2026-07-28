create type public.order_request_intent as enum ('order', 'quotation', 'availability_check');
create type public.customer_enquiry_type as enum ('product_question', 'callback_request', 'sales_contact', 'quantity_help', 'general_question');
create type public.notification_status as enum ('pending', 'sent', 'failed');

alter table public.order_requests
  add column request_intent public.order_request_intent not null default 'order',
  add column idempotency_key text,
  add column normalized_telephone text;

alter table public.customer_questions
  add column question_number text unique,
  add column enquiry_type public.customer_enquiry_type not null default 'general_question',
  add column preferred_contact_method public.contact_method,
  add column idempotency_key text,
  add column normalized_telephone text,
  add column preferred_callback_period text;

alter table public.notifications
  add column status public.notification_status not null default 'pending',
  add column attempts integer not null default 0 check (attempts >= 0),
  add column next_attempt_at timestamptz,
  add column last_error text;

create unique index order_requests_customer_idempotency_idx
  on public.order_requests (customer_id, idempotency_key)
  where idempotency_key is not null;

create unique index customer_questions_customer_idempotency_idx
  on public.customer_questions (customer_id, idempotency_key)
  where idempotency_key is not null;

create index order_requests_customer_created_idx on public.order_requests (customer_id, created_at desc);
create index customer_questions_customer_created_idx on public.customer_questions (customer_id, created_at desc);
create index notifications_pending_idx on public.notifications (status, next_attempt_at, created_at);

create sequence public.customer_question_number_seq;

create or replace function public.set_customer_question_number()
returns trigger
language plpgsql
as $$
begin
  if new.question_number is null or new.question_number = '' then
    new.question_number = 'ENQ-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.customer_question_number_seq')::text, 5, '0');
  end if;
  return new;
end;
$$;

create trigger set_customer_question_number
before insert on public.customer_questions
for each row execute function public.set_customer_question_number();

create or replace function public.normalize_ethiopian_phone(value text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  if value is null then
    raise exception 'invalid_phone';
  end if;

  digits := regexp_replace(value, '[^0-9+]', '', 'g');

  if digits ~ '^\+251[0-9]{9}$' then
    return digits;
  elsif digits ~ '^251[0-9]{9}$' then
    return '+' || digits;
  elsif digits ~ '^0[0-9]{9}$' then
    return '+251' || substring(digits from 2);
  elsif digits ~ '^[0-9]{9}$' then
    return '+251' || digits;
  end if;

  raise exception 'invalid_phone';
end;
$$;

create or replace function public.is_public_request_product(product_record public.products)
returns boolean
language sql
stable
as $$
  select product_record.is_public
    and product_record.technical_review_status = 'approved'
    and product_record.approved_by is not null
    and product_record.approved_at is not null
    and product_record.last_reviewed_at is not null
    and product_record.approved_source_document_id is not null
    and exists (
      select 1
      from public.product_documents d
      where d.id = product_record.approved_source_document_id
        and d.product_id = product_record.id
        and d.review_status = 'approved'
        and d.approved_by is not null
        and d.approved_at is not null
    );
$$;

create or replace function public.create_customer_order_request(
  p_customer_id uuid,
  p_intent public.order_request_intent,
  p_idempotency_key text,
  p_product_slug text,
  p_pack_size_id uuid,
  p_quantity numeric,
  p_delivery_preference public.delivery_preference,
  p_customer_name text,
  p_telephone text,
  p_region text,
  p_city_or_town text,
  p_preferred_contact_method public.contact_method,
  p_company_or_farm_name text default null,
  p_woreda text default null,
  p_delivery_address text default null,
  p_required_date date default null,
  p_customer_note text default null
)
returns table (
  request_number text,
  request_intent public.order_request_intent,
  status public.order_request_status,
  submitted_at timestamptz,
  product_slug text,
  product_name text,
  pack_size text,
  quantity numeric,
  delivery_preference public.delivery_preference,
  region text,
  city_or_town text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing public.order_requests%rowtype;
  customer_row public.customers%rowtype;
  product_row public.products%rowtype;
  pack_row public.product_pack_sizes%rowtype;
  request_row public.order_requests%rowtype;
  phone text;
  pack_label text;
begin
  if p_idempotency_key !~ '^[0-9a-fA-F-]{36}$' then raise exception 'invalid_idempotency_key'; end if;
  if p_quantity <= 0 or p_quantity > 10000 then raise exception 'invalid_quantity'; end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2 or length(trim(p_customer_name)) > 120 then raise exception 'invalid_customer_name'; end if;
  if length(trim(coalesce(p_region, ''))) < 1 or length(trim(p_region)) > 120 then raise exception 'invalid_region'; end if;
  if length(trim(coalesce(p_city_or_town, ''))) < 1 or length(trim(p_city_or_town)) > 120 then raise exception 'invalid_city'; end if;
  if p_delivery_preference = 'delivery' and length(trim(coalesce(p_delivery_address, ''))) < 1 then raise exception 'delivery_address_required'; end if;
  if length(coalesce(p_customer_note, '')) > 1000 then raise exception 'note_too_long'; end if;

  select * into customer_row from public.customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;

  select * into existing
  from public.order_requests
  where customer_id = p_customer_id and idempotency_key = p_idempotency_key;

  if found then
    return query
      select existing.request_number, existing.request_intent, existing.status, existing.created_at,
        p.slug, p.name, i.pack_size_label, i.quantity, existing.delivery_preference, existing.region, existing.city_or_town
      from public.order_request_items i
      join public.products p on p.id = i.product_id
      where i.order_request_id = existing.id
      limit 1;
    return;
  end if;

  select * into product_row from public.products where slug = p_product_slug;
  if not found or not public.is_public_request_product(product_row) then raise exception 'product_unavailable'; end if;

  select * into pack_row
  from public.product_pack_sizes
  where id = p_pack_size_id and product_id = product_row.id and is_active;
  if not found then raise exception 'pack_size_unavailable'; end if;

  phone := public.normalize_ethiopian_phone(p_telephone);
  pack_label := pack_row.pack_size::text || ' ' || pack_row.unit;

  insert into public.order_requests (
    request_intent, idempotency_key, customer_id, customer_name, telephone, normalized_telephone,
    company_or_farm_name, region, city_or_town, woreda, delivery_address, delivery_preference,
    required_date, preferred_contact_method, customer_note, status, duplicate_key, telegram_user_id
  ) values (
    p_intent, p_idempotency_key, p_customer_id, trim(p_customer_name), phone, phone,
    nullif(trim(coalesce(p_company_or_farm_name, '')), ''), trim(p_region), trim(p_city_or_town),
    nullif(trim(coalesce(p_woreda, '')), ''), nullif(trim(coalesce(p_delivery_address, '')), ''),
    p_delivery_preference, p_required_date, p_preferred_contact_method,
    nullif(trim(coalesce(p_customer_note, '')), ''), 'submitted',
    p_customer_id::text || ':' || p_idempotency_key, customer_row.telegram_user_id
  ) returning * into request_row;

  insert into public.order_request_items (order_request_id, product_id, pack_size_id, pack_size_label, quantity, quantity_unit)
  values (request_row.id, product_row.id, pack_row.id, pack_label, p_quantity, 'pack');

  insert into public.order_status_history (order_request_id, from_status, to_status, note)
  values (request_row.id, null, 'submitted', 'Customer submitted request');

  insert into public.activity_logs (action, entity_type, entity_id, metadata)
  values ('order_request.submitted', 'order_requests', request_row.id, jsonb_build_object(
    'request_number', request_row.request_number,
    'request_intent', request_row.request_intent,
    'customer_id', p_customer_id
  ));

  insert into public.notifications (recipient_telegram_user_id, channel, subject, body)
  values (
    customer_row.telegram_user_id,
    'telegram',
    'Request received',
    'Your request ' || request_row.request_number || ' has been received. A KKGT salesperson will confirm availability, price, payment arrangements and delivery.'
  );

  return query
    select request_row.request_number, request_row.request_intent, request_row.status, request_row.created_at,
      product_row.slug, product_row.name, pack_label, p_quantity, request_row.delivery_preference, request_row.region, request_row.city_or_town;
end;
$$;

create or replace function public.create_customer_question(
  p_customer_id uuid,
  p_enquiry_type public.customer_enquiry_type,
  p_idempotency_key text,
  p_question text,
  p_customer_name text,
  p_telephone text,
  p_preferred_contact_method public.contact_method,
  p_product_slug text default null,
  p_preferred_callback_period text default null
)
returns table (
  question_number text,
  enquiry_type public.customer_enquiry_type,
  status public.question_status,
  submitted_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing public.customer_questions%rowtype;
  customer_row public.customers%rowtype;
  product_row public.products%rowtype;
  question_row public.customer_questions%rowtype;
  phone text;
begin
  if p_idempotency_key !~ '^[0-9a-fA-F-]{36}$' then raise exception 'invalid_idempotency_key'; end if;
  if length(trim(coalesce(p_question, ''))) < 3 or length(trim(p_question)) > 2000 then raise exception 'invalid_question'; end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2 or length(trim(p_customer_name)) > 120 then raise exception 'invalid_customer_name'; end if;

  select * into customer_row from public.customers where id = p_customer_id;
  if not found then raise exception 'customer_not_found'; end if;

  select * into existing
  from public.customer_questions
  where customer_id = p_customer_id and idempotency_key = p_idempotency_key;
  if found then
    return query select existing.question_number, existing.enquiry_type, existing.status, existing.created_at;
    return;
  end if;

  if p_product_slug is not null and trim(p_product_slug) <> '' then
    select * into product_row from public.products where slug = p_product_slug;
    if not found or not public.is_public_request_product(product_row) then raise exception 'product_unavailable'; end if;
  end if;

  phone := public.normalize_ethiopian_phone(p_telephone);

  insert into public.customer_questions (
    customer_id, product_id, customer_name, telephone, normalized_telephone, question,
    enquiry_type, preferred_contact_method, preferred_callback_period, status, assigned_to, telegram_user_id, idempotency_key
  ) values (
    p_customer_id, product_row.id, trim(p_customer_name), phone, phone, trim(p_question),
    p_enquiry_type, p_preferred_contact_method, nullif(trim(coalesce(p_preferred_callback_period, '')), ''),
    'submitted', null, customer_row.telegram_user_id, p_idempotency_key
  ) returning * into question_row;

  insert into public.activity_logs (action, entity_type, entity_id, metadata)
  values ('customer_question.submitted', 'customer_questions', question_row.id, jsonb_build_object(
    'question_number', question_row.question_number,
    'enquiry_type', question_row.enquiry_type,
    'customer_id', p_customer_id
  ));

  insert into public.notifications (recipient_telegram_user_id, channel, subject, body)
  values (
    customer_row.telegram_user_id,
    'telegram',
    'Enquiry received',
    'Your enquiry ' || question_row.question_number || ' has been received. A KKGT team member will review it.'
  );

  return query select question_row.question_number, question_row.enquiry_type, question_row.status, question_row.created_at;
end;
$$;

revoke all on function public.create_customer_order_request(uuid, public.order_request_intent, text, text, uuid, numeric, public.delivery_preference, text, text, text, text, public.contact_method, text, text, text, date, text) from public;
revoke all on function public.create_customer_question(uuid, public.customer_enquiry_type, text, text, text, text, public.contact_method, text, text) from public;
grant execute on function public.create_customer_order_request(uuid, public.order_request_intent, text, text, uuid, numeric, public.delivery_preference, text, text, text, text, public.contact_method, text, text, text, date, text) to service_role;
grant execute on function public.create_customer_question(uuid, public.customer_enquiry_type, text, text, text, text, public.contact_method, text, text) to service_role;

comment on function public.create_customer_order_request is
  'Server-only atomic customer order/quotation/availability request creation. Validates customer, public product, active pack size, idempotency and snapshots customer contact data.';
comment on function public.create_customer_question is
  'Server-only atomic customer enquiry creation. Does not calculate agrochemical quantities or recommendations.';
