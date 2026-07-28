revoke execute on function public.create_customer_order_request(
  uuid, public.order_request_intent, text, text, uuid, numeric,
  public.delivery_preference, text, text, text, text, public.contact_method,
  text, text, text, date, text
) from anon, authenticated;

revoke execute on function public.create_customer_question(
  uuid, public.customer_enquiry_type, text, text, text, text,
  public.contact_method, text, text
) from anon, authenticated;

revoke execute on function public.has_role(public.app_role) from anon;
revoke execute on function public.is_staff() from anon;

alter function public.touch_updated_at() set search_path = public, pg_temp;
alter function public.set_order_request_number() set search_path = public, pg_temp;
alter function public.validate_product_publication() set search_path = public, pg_temp;
alter function public.prevent_source_document_downgrade() set search_path = public, pg_temp;
alter function public.validate_approved_use() set search_path = public, pg_temp;
alter function public.set_customer_question_number() set search_path = public, pg_temp;
alter function public.normalize_ethiopian_phone(text) set search_path = public, pg_temp;
alter function public.is_public_request_product(public.products) set search_path = public, pg_temp;
