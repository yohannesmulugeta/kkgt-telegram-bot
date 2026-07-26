export type TelegramThemeParams = Record<string, string | undefined>;

export type TelegramUserDisplay = {
  id?: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
};

export type TelegramWebApp = {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
  };
  themeParams?: TelegramThemeParams;
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  openTelegramLink?: (url: string) => void;
  onEvent?: (event: "themeChanged" | "viewportChanged", callback: () => void) => void;
  offEvent?: (event: "themeChanged" | "viewportChanged", callback: () => void) => void;
  safeAreaInset?: Partial<Record<"top" | "bottom" | "left" | "right", number>>;
  contentSafeAreaInset?: Partial<Record<"top" | "bottom" | "left" | "right", number>>;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

