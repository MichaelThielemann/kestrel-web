import { randomBytes } from "node:crypto";
import type { H3Event } from "h3";
import { isAdminPath } from "#kestrel-core/admin-path";

const NONCED_TAG = /<script(?=[\s>])[^>]*>|<link(?=\s)[^>]*\srel=["']?modulepreload\b[^>]*>/gi;
const NONCE_ATTRIBUTE = /\snonce=("[^"]*"|'[^']*'|[^\s>]*)/gi;
const OWN_POLICY = "kestrelAdminCsp";

interface HtmlChunks {
  head: string[];
  bodyPrepend: string[];
  body: string[];
  bodyAppend: string[];
}

/** The policy every admin answer carries; styles stay unrestricted, so stylesheets from a project's `app.head` keep loading. */
export function adminContentSecurityPolicy(nonce: string): string {
  return `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`;
}

/** Sets `nonce` on every `<script>` and `<link rel="modulepreload">` of an HTML chunk, replacing a nonce the tag already had. */
export function withNonce(html: string, nonce: string): string {
  return html.replace(NONCED_TAG, (tag) => {
    const name = tag.startsWith("<l") || tag.startsWith("<L") ? "<link" : "<script";
    return `${name} nonce="${nonce}"${tag.slice(name.length).replace(NONCE_ATTRIBUTE, "")}`;
  });
}

function nonceChunks(html: HtmlChunks, nonce: string): void {
  for (const key of ["head", "bodyPrepend", "body", "bodyAppend"] as const) html[key] = html[key].map((chunk) => withNonce(chunk, nonce));
}

function headerValues(value: ReturnType<typeof getResponseHeader>): string[] {
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value]).map(String);
}

function setPolicy(event: H3Event, policy: string): void {
  const previous: unknown = event.context[OWN_POLICY];
  const others = headerValues(getResponseHeader(event, "content-security-policy")).filter((value) => value !== previous);
  event.context[OWN_POLICY] = policy;
  setResponseHeader(event, "content-security-policy", others.length === 0 ? policy : [...others, policy]);
}

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("render:html", (html, { event }) => {
    if (!isAdminPath(getRequestURL(event).pathname, useRuntimeConfig(event).app.baseURL)) return;
    const nonce = randomBytes(16).toString("base64");
    nonceChunks(html, nonce);
    setPolicy(event, adminContentSecurityPolicy(nonce));
    setResponseHeader(event, "cache-control", "no-store");
  });
});
