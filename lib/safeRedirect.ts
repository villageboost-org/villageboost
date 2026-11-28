// Only allow redirects to paths on this site.
// "/start-campaign" → allowed. "//good.com" or "https://good.com" → fallback.
export function safeNextPath(
  value: string | null | undefined,
  fallback: string,
): string {
  if (value && value.startsWith("/") && !value.startsWith("//")) return value;
  return fallback;
}