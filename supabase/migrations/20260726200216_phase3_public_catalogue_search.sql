create index products_public_reviewed_idx
  on public.products (is_public, technical_review_status, last_reviewed_at desc, name);

create index product_translations_name_idx on public.product_translations (language, name);
create index category_translations_name_idx on public.category_translations (language, name);
create index product_documents_public_idx on public.product_documents (product_id, review_status, document_type);

drop function if exists public.search_public_products(public.language_code, text, text, uuid, public.target_type, text, public.availability_status, text, integer, integer);

create or replace function public.search_public_products(
  p_language public.language_code default 'en',
  p_query text default null,
  p_category_slug text default null,
  p_crop_id uuid default null,
  p_target_type public.target_type default null,
  p_formulation text default null,
  p_availability public.availability_status default null,
  p_sort text default 'recommended',
  p_limit integer default 12,
  p_offset integer default 0
)
returns table (
  id uuid,
  slug text,
  name text,
  category_slug text,
  category_name text,
  description text,
  active_ingredient text,
  formulation text,
  availability public.availability_status,
  last_reviewed_at timestamptz,
  pack_sizes text[],
  total_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with normalized as (
    select
      nullif(left(trim(coalesce(p_query, '')), 80), '') as query,
      nullif(trim(coalesce(p_category_slug, '')), '') as category_slug,
      nullif(trim(coalesce(p_formulation, '')), '') as formulation
  ),
  matched as (
    select
      p.id,
      p.slug,
      coalesce(pt_lang.name, pt_en.name, p.name) as name,
      c.slug as category_slug,
      coalesce(ct_lang.name, ct_en.name, c.slug) as category_name,
      coalesce(pt_lang.product_purpose, pt_en.product_purpose, p.product_purpose) as description,
      p.active_ingredient,
      p.formulation,
      p.availability,
      p.last_reviewed_at,
      c.sort_order,
      p.created_at
    from public.products p
    join public.categories c on c.id = p.category_id and c.is_active
    join public.product_documents source_doc
      on source_doc.id = p.approved_source_document_id
      and source_doc.product_id = p.id
      and source_doc.review_status = 'approved'
      and source_doc.approved_by is not null
      and source_doc.approved_at is not null
    left join public.product_translations pt_lang on pt_lang.product_id = p.id and pt_lang.language = p_language
    left join public.product_translations pt_en on pt_en.product_id = p.id and pt_en.language = 'en'
    left join public.category_translations ct_lang on ct_lang.category_id = c.id and ct_lang.language = p_language
    left join public.category_translations ct_en on ct_en.category_id = c.id and ct_en.language = 'en'
    cross join normalized n
    where p.is_public
      and p.technical_review_status = 'approved'
      and p.approved_by is not null
      and p.approved_at is not null
      and p.last_reviewed_at is not null
      and (n.category_slug is null or c.slug = n.category_slug)
      and (p_availability is null or p.availability = p_availability)
      and (n.formulation is null or p.formulation ilike '%' || n.formulation || '%')
      and (
        p_crop_id is null
        or exists (
          select 1 from public.product_approved_uses u
          where u.product_id = p.id
            and u.review_status = 'approved'
            and u.crop_id = p_crop_id
        )
      )
      and (
        p_target_type is null
        or exists (
          select 1 from public.product_approved_uses u
          where u.product_id = p.id
            and u.review_status = 'approved'
            and u.target_type = p_target_type
        )
      )
      and (
        n.query is null
        or coalesce(pt_lang.name, pt_en.name, p.name) ilike '%' || n.query || '%'
        or coalesce(p.active_ingredient, '') ilike '%' || n.query || '%'
        or coalesce(p.formulation, '') ilike '%' || n.query || '%'
        or coalesce(ct_lang.name, ct_en.name, c.slug) ilike '%' || n.query || '%'
        or exists (
          select 1
          from public.product_approved_uses u
          left join public.crops crop on crop.id = u.crop_id and crop.is_active
          left join public.pests pest on pest.id = u.pest_id and pest.is_active
          left join public.weeds weed on weed.id = u.weed_id and weed.is_active
          left join public.diseases disease on disease.id = u.disease_id and disease.is_active
          where u.product_id = p.id
            and u.review_status = 'approved'
            and (
              crop.name ilike '%' || n.query || '%'
              or pest.name ilike '%' || n.query || '%'
              or weed.name ilike '%' || n.query || '%'
              or disease.name ilike '%' || n.query || '%'
              or crop.name_i18n::text ilike '%' || n.query || '%'
              or pest.name_i18n::text ilike '%' || n.query || '%'
              or weed.name_i18n::text ilike '%' || n.query || '%'
              or disease.name_i18n::text ilike '%' || n.query || '%'
            )
        )
      )
  ),
  counted as (
    select matched.*, count(*) over() as total_count
    from matched
  )
  select
    counted.id,
    counted.slug,
    counted.name,
    counted.category_slug,
    counted.category_name,
    counted.description,
    counted.active_ingredient,
    counted.formulation,
    counted.availability,
    counted.last_reviewed_at,
    coalesce(
      array_agg((pps.pack_size::text || ' ' || pps.unit) order by pps.sort_order, pps.pack_size) filter (where pps.id is not null),
      array[]::text[]
    ) as pack_sizes,
    counted.total_count
  from counted
  left join public.product_pack_sizes pps on pps.product_id = counted.id and pps.is_active
  group by counted.id, counted.slug, counted.name, counted.category_slug, counted.category_name, counted.description,
    counted.active_ingredient, counted.formulation, counted.availability, counted.last_reviewed_at,
    counted.total_count, counted.sort_order, counted.created_at
  order by
    case when p_sort = 'name_asc' then counted.name end asc,
    case when p_sort = 'name_desc' then counted.name end desc,
    case when p_sort = 'recently_reviewed' then counted.last_reviewed_at end desc,
    counted.sort_order asc,
    counted.name asc,
    counted.created_at desc
  limit least(greatest(coalesce(p_limit, 12), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

comment on function public.search_public_products is
  'Public catalogue search over approved, source-backed products only. SECURITY INVOKER keeps RLS effective and the return shape excludes administrative fields.';

grant execute on function public.search_public_products(public.language_code, text, text, uuid, public.target_type, text, public.availability_status, text, integer, integer)
  to anon, authenticated;
