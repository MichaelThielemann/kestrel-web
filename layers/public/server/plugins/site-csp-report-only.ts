import { isAdminPath } from "#kestrel-core/admin-path";

/** The `Content-Security-Policy-Report-Only` value for `runtimeConfig.kestrel.siteCspReportOnly`, or `undefined` for an empty one, which sends no header. */
export function siteReportOnlyPolicy(value: unknown): string | undefined {
  const policy = String(value ?? "").trim();
  if (/[\r\n]/.test(policy)) throw new Error("site csp: siteCspReportOnly (NUXT_KESTREL_SITE_CSP_REPORT_ONLY) must be one line");
  return policy === "" ? undefined : policy;
}

export default defineNitroPlugin((nitro) => {
  const runtime = useRuntimeConfig();
  const policy = siteReportOnlyPolicy(runtime.kestrel.siteCspReportOnly);
  if (policy === undefined) return;
  nitro.hooks.hook("render:html", (_html, { event }) => {
    if (isAdminPath(getRequestURL(event).pathname, runtime.app.baseURL)) return;
    setResponseHeader(event, "content-security-policy-report-only", policy);
  });
});
