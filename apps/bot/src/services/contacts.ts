import type { SupabaseClient } from "@supabase/supabase-js";
import { t } from "@kkgt/shared";

type ContactRow = {
  label: string;
  contact_type: string;
  value: string;
};

export async function getContactText(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase
    .from("contacts")
    .select("label, contact_type, value")
    .eq("is_public", true)
    .order("sort_order", { ascending: true })
    .returns<ContactRow[]>();

  if (error || !data?.length) return t("en", "contactUnavailable");
  return data.map((contact) => `${contact.label}: ${contact.value}`).join("\n");
}

