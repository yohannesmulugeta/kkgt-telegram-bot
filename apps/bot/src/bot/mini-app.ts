import { buildMiniAppUrl, type MiniAppRoute } from "@kkgt/shared";

export function miniAppUrl(baseUrl: string, route: MiniAppRoute = "/") {
  return buildMiniAppUrl(baseUrl, route);
}

