/** Next may normalize request.url to its bind host. Preserve the actual HTTP authority. */
export function getRequestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (!host || /[\s,/@\\?#]/.test(host)) return url.origin;
  try {
    const candidate = new URL(`${url.protocol}//${host}`);
    return candidate.origin;
  } catch {
    return url.origin;
  }
}

/** Browser auth mutations must originate from this application. Native clients may omit Origin. */
export function isSameOriginRequest(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === getRequestOrigin(request); } catch { return false; }
}
