import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeLanguage, type SafeCustomer } from "@kkgt/shared";
import type { VerifiedTelegramUser } from "../security/telegram-init-data";

type CustomerRow = {
  id: string;
  telegram_user_id: number;
  full_name: string;
  preferred_language: string;
};

export async function syncTelegramCustomer(supabase: SupabaseClient, user: VerifiedTelegramUser): Promise<SafeCustomer> {
  const { data: existing, error: selectError } = await supabase
    .from("customers")
    .select("id, telegram_user_id, full_name, preferred_language")
    .eq("telegram_user_id", user.id)
    .maybeSingle<CustomerRow>();

  if (selectError) throw new Error("customer_sync_failed");

  const displayName = makeDisplayName(user);
  const patch = {
    telegram_username: user.username ?? null,
    telegram_first_name: user.firstName ?? null,
    telegram_last_name: user.lastName ?? null,
    telegram_language_code: user.languageCode,
    telegram_last_seen_at: new Date().toISOString(),
    preferred_language: user.languageCode,
  };

  if (existing) {
    const { data, error } = await supabase
      .from("customers")
      .update(patch)
      .eq("id", existing.id)
      .select("id, telegram_user_id, full_name, preferred_language")
      .single<CustomerRow>();
    if (error) throw new Error("customer_sync_failed");
    return toSafeCustomer(data);
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      telegram_user_id: user.id,
      full_name: displayName,
      telephone: null,
      ...patch,
    })
    .select("id, telegram_user_id, full_name, preferred_language")
    .single<CustomerRow>();
  if (error) throw new Error("customer_sync_failed");

  await supabase.from("activity_logs").insert({
    action: "customer.created",
    entity_type: "customers",
    entity_id: data.id,
    metadata: { source: "telegram", telegram_user_id: String(user.id) },
  });

  return toSafeCustomer(data);
}

export async function getCustomerById(supabase: SupabaseClient, customerId: string): Promise<SafeCustomer> {
  const { data, error } = await supabase
    .from("customers")
    .select("id, telegram_user_id, full_name, preferred_language")
    .eq("id", customerId)
    .single<CustomerRow>();
  if (error) throw new Error("customer_not_found");
  return toSafeCustomer(data);
}

export async function updateTelegramCustomerLanguage(supabase: SupabaseClient, telegramUserId: number, language: string) {
  const preferred_language = normalizeLanguage(language);
  await supabase.from("customers").update({ preferred_language }).eq("telegram_user_id", telegramUserId);
}

function toSafeCustomer(row: CustomerRow): SafeCustomer {
  return {
    id: row.id,
    telegramUserId: String(row.telegram_user_id),
    displayName: row.full_name,
    preferredLanguage: normalizeLanguage(row.preferred_language),
  };
}

function makeDisplayName(user: VerifiedTelegramUser): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || "Telegram Customer";
}

