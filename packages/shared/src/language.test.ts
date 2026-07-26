import { describe, expect, it } from "vitest";
import { languageSchema, normalizeLanguage } from "./language";

describe("language validation", () => {
  it("accepts supported languages", () => {
    expect(languageSchema.parse("om")).toBe("om");
  });

  it("normalizes unsupported languages to English", () => {
    expect(normalizeLanguage("fr")).toBe("en");
  });
});

