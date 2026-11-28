const ADMIN_PATH = /^\/admin(\/|$)/i;

/** The request path without `app.baseURL`, as Nitro matches it against route rules. */
export function withoutBase(pathname: string, baseURL: string): string {
  if (baseURL === "" || baseURL === "/") return pathname;
  const base = baseURL.endsWith("/") ? baseURL.slice(0, -1) : baseURL;
  if (!pathname.startsWith(base)) return pathname;
  const next = pathname[base.length];
  if (next !== undefined && next !== "/" && next !== "?") return pathname;
  return `/${pathname.slice(base.length).replace(/^\/+/, "")}`;
}

/** Whether a request path, percent-encoded or not, names a page of the admin. */
export function isAdminPath(pathname: string, baseURL: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }
  return ADMIN_PATH.test(withoutBase(decoded, baseURL));
}
