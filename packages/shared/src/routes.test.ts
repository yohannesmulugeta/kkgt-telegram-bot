import { describe, expect, it } from "vitest";
import { assertMiniAppRoute, buildMiniAppUrl } from "./routes";

describe("Mini App routes", () => {
  it("builds allowed route URLs", () => {
    expect(buildMiniAppUrl("https://mini.example/app?x=1", "/products")).toBe("https://mini.example/products");
  });

  it("preserves approved query params only", () => {
    expect(buildMiniAppUrl("https://mini.example", "/finder", { lang: "en", token: "nope" })).toBe("https://mini.example/finder?lang=en");
  });

  it("rejects unsafe routes", () => {
    expect(() => assertMiniAppRoute("https://evil.example")).toThrow();
  });
});

