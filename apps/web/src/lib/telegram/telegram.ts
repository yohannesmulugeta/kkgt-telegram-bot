import type { TelegramUserDisplay, TelegramWebApp } from "./types";

export function getTelegramWebApp(): TelegramWebApp | undefined {
  return window.Telegram?.WebApp;
}

export function isTelegramAvailable(): boolean {
  return Boolean(getTelegramWebApp()?.initData);
}

export function getRawInitData(): string {
  return getTelegramWebApp()?.initData ?? "";
}

export function getDisplayUser(): TelegramUserDisplay | undefined {
  const user = getTelegramWebApp()?.initDataUnsafe?.user;
  if (!user) return undefined;
  return {
    id: user.id,
    firstName: user.first_name,
    lastName: user.last_name,
    username: user.username,
    languageCode: user.language_code,
  };
}

export function ready() {
  getTelegramWebApp()?.ready?.();
}

export function expand() {
  getTelegramWebApp()?.expand?.();
}

export function closeMiniApp() {
  getTelegramWebApp()?.close?.();
}

export function openTelegramLink(url: string) {
  const parsed = new URL(url);
  if (!["https:", "tg:"].includes(parsed.protocol)) return;
  getTelegramWebApp()?.openTelegramLink?.(parsed.toString());
}

