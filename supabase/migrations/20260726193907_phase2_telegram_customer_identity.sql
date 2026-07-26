alter table public.customers
  alter column telephone drop not null,
  add column telegram_username text,
  add column telegram_first_name text,
  add column telegram_last_name text,
  add column telegram_language_code text,
  add column telegram_last_seen_at timestamptz;

comment on column public.customers.telegram_user_id is
  'Stable numeric Telegram user identity verified from Mini App initData or Telegram bot updates. Do not use username as a primary identifier.';

comment on column public.customers.telegram_username is
  'Display-only Telegram username. Usernames can change and must not be used as stable identity.';

comment on column public.customers.telephone is
  'Optional at customer creation because Telegram Mini App identity does not provide a telephone number. Order requests still collect telephone explicitly.';

create index customers_telegram_last_seen_idx on public.customers (telegram_last_seen_at desc);
