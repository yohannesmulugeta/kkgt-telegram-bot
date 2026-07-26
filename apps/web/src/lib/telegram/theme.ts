import { getTelegramWebApp } from "./telegram";

const themeMap: Record<string, string> = {
  bg_color: "--tg-bg-color",
  text_color: "--tg-text-color",
  hint_color: "--tg-hint-color",
  button_color: "--tg-button-color",
  button_text_color: "--tg-button-text-color",
  secondary_bg_color: "--tg-secondary-bg-color",
};

export function applyTelegramTheme() {
  const webApp = getTelegramWebApp();
  const root = document.documentElement;
  for (const [key, variable] of Object.entries(themeMap)) {
    const value = webApp?.themeParams?.[key];
    if (value && /^#[0-9a-f]{6}$/i.test(value)) {
      root.style.setProperty(variable, value);
    }
  }

  const inset = webApp?.contentSafeAreaInset ?? webApp?.safeAreaInset;
  if (inset) {
    root.style.setProperty("--safe-top", `${inset.top ?? 0}px`);
    root.style.setProperty("--safe-bottom", `${inset.bottom ?? 0}px`);
  }
}

export function subscribeThemeChanges(callback: () => void) {
  const webApp = getTelegramWebApp();
  webApp?.onEvent?.("themeChanged", callback);
  webApp?.onEvent?.("viewportChanged", callback);
  return () => {
    webApp?.offEvent?.("themeChanged", callback);
    webApp?.offEvent?.("viewportChanged", callback);
  };
}

