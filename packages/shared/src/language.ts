import { z } from "zod";

export const languages = ["en", "am", "om"] as const;
export type LanguageCode = (typeof languages)[number];

export const languageSchema = z.enum(languages);

export const languageLabels: Record<LanguageCode, string> = {
  en: "English",
  am: "Amharic",
  om: "Afaan Oromoo",
};

export function normalizeLanguage(value: unknown): LanguageCode {
  return languageSchema.catch("en").parse(value);
}

