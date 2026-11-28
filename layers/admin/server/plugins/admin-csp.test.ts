import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface HtmlContext {
  htmlAttrs: string[];
  head: string[];
  bodyAttrs: string[];
  bodyPrepend: string[];
  body: string[];
  bodyAppend: string[];
}

interface FakeEvent {
  path: string;
  headers: Map<string, string | string[]>;
  context: Record<string, unknown>;
}

type RenderHtml = (html: HtmlContext, extra: { event: FakeEvent }) => void;
type Plugin = (nitro: { hooks: { hook: (name: string, handler: RenderHtml) => void } }) => void;

function isPlugin(value: unknown): value is Plugin {
  return typeof value === "function";
}

const SHELL_HEAD = [
  '<meta charset="utf-8">',
  '<link rel="stylesheet" href="https://fonts.example.com/css2?family=Inter" crossorigin>',
  '<link rel="modulepreload" crossorigin href="/_nuxt/entry.js">',
  '<script type="importmap">{"imports":{"#entry":"/_nuxt/entry.js"}}</script>',
  '<script type="module" src="/_nuxt/entry.js" crossorigin></script>',
  '<script src="https://analytics.example.com/tag.js" nonce="stale"></script>',
].join("");
const SHELL_BODY_APPEND = '<script type="application/json" data-nuxt-data="nuxt-app" id="__NUXT_DATA__">[{}]</script><script>window.__NUXT__={};window.__NUXT__.config={public:{}}</script>';

function shell(): HtmlContext {
  return { htmlAttrs: [], head: [SHELL_HEAD], bodyAttrs: [], bodyPrepend: ["<script>document.documentElement.dataset.theme='light'</script>"], body: ['<div id="__nuxt"></div>'], bodyAppend: [SHELL_BODY_APPEND] };
}

const baseURL = { value: "/" };

async function loadHook(): Promise<RenderHtml> {
  const module = await import("./admin-csp");
  if (!isPlugin(module.default)) throw new Error("the plugin does not export a function");
  let renderHtml: RenderHtml | undefined;
  module.default({ hooks: { hook: (name, handler) => { if (name === "render:html") renderHtml = handler; } } });
  if (renderHtml === undefined) throw new Error("the plugin registers no render:html hook");
  return renderHtml;
}

function render(hook: RenderHtml, path: string, event: FakeEvent = { path, headers: new Map(), context: {} }): { html: HtmlContext; csp: string | undefined; event: FakeEvent } {
  const html = shell();
  hook(html, { event });
  const csp = event.headers.get("content-security-policy");
  return { html, csp: Array.isArray(csp) ? csp.at(-1) : csp, event };
}

function nonceOf(csp: string | undefined): string {
  const nonce = /'nonce-([^']+)'/.exec(csp ?? "")?.[1];
  if (nonce === undefined) throw new Error(`no nonce in ${String(csp)}`);
  return nonce;
}

function adminPolicy(nonce: string): string {
  return `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`;
}

function tags(html: HtmlContext, pattern: RegExp): string[] {
  return [...html.head, ...html.bodyPrepend, ...html.body, ...html.bodyAppend].flatMap((chunk) => chunk.match(pattern) ?? []);
}

describe("admin content security policy", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
    vi.stubGlobal("getRequestURL", (event: FakeEvent) => new URL(event.path, "http://localhost"));
    vi.stubGlobal("setResponseHeader", (event: FakeEvent, name: string, value: string | string[]) => event.headers.set(name, value));
    vi.stubGlobal("getResponseHeader", (event: FakeEvent, name: string) => event.headers.get(name));
    vi.stubGlobal("useRuntimeConfig", () => ({ app: { baseURL: baseURL.value } }));
    baseURL.value = "/";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends a nonce policy for scripts, plugins, the base URL and framing on every admin route", async () => {
    const hook = await loadHook();
    for (const path of ["/admin", "/admin/", "/admin/login", "/admin/pages/home?tab=seo", "/Admin/login", "/ADMIN/pages"]) {
      const { csp } = render(hook, path);
      expect(csp, path).toBe(adminPolicy(nonceOf(csp)));
    }
  });

  it("leaves styles and every other fetch unrestricted", async () => {
    const { csp } = render(await loadHook(), "/admin");
    expect(csp).not.toMatch(/style-src|default-src/);
  });

  it("draws a new nonce for every answer", async () => {
    const hook = await loadHook();
    const nonces = new Set(Array.from({ length: 5 }, () => nonceOf(render(hook, "/admin/login").csp)));
    expect(nonces.size).toBe(5);
    for (const nonce of nonces) expect(Buffer.from(nonce, "base64")).toHaveLength(16);
  });

  it("puts the nonce on every script of the shell, replacing one a tag already had", async () => {
    const { html, csp } = render(await loadHook(), "/admin/login");
    const nonce = nonceOf(csp);
    const scripts = tags(html, /<script[\s>][^>]*>/g);
    expect(scripts).toHaveLength(6);
    for (const script of scripts) expect(script.match(/\snonce="[^"]*"/g), script).toEqual([` nonce="${nonce}"`]);
    expect(html.head.join("")).toContain(`<script nonce="${nonce}" src="https://analytics.example.com/tag.js"></script>`);
  });

  it("puts the nonce on module preloads and not on stylesheets", async () => {
    const { html, csp } = render(await loadHook(), "/admin");
    const nonce = nonceOf(csp);
    expect(tags(html, /<link[^>]*>/g)).toEqual([
      '<link rel="stylesheet" href="https://fonts.example.com/css2?family=Inter" crossorigin>',
      `<link nonce="${nonce}" rel="modulepreload" crossorigin href="/_nuxt/entry.js">`,
    ]);
  });

  it("keeps the content of the scripts", async () => {
    const { html } = render(await loadHook(), "/admin");
    expect(html.bodyAppend.join("")).toMatch(/<script nonce="[^"]+">window\.__NUXT__=\{\};window\.__NUXT__\.config=\{public:\{\}\}<\/script>$/);
    expect(html.body).toEqual(['<div id="__nuxt"></div>']);
  });

  it("matches the admin below the app's base URL", async () => {
    const hook = await loadHook();
    baseURL.value = "/site/";
    expect(render(hook, "/site/admin/login").csp).toMatch(/^script-src 'nonce-/);
    expect(render(hook, "/site/Admin").csp).toMatch(/^script-src 'nonce-/);
    expect(render(hook, "/site/pages").csp).toBeUndefined();
    expect(render(hook, "/site/administration").csp).toBeUndefined();
    expect(render(hook, "/siteadmin").csp).toBeUndefined();
    expect(render(hook, "/site//admin").csp).toMatch(/^script-src 'nonce-/);
    baseURL.value = "/site";
    expect(render(hook, "/siteadmin/login").csp).toBeUndefined();
    expect(render(hook, "/site//admin/login").csp).toMatch(/^script-src 'nonce-/);
  });

  it("matches a percent-encoded admin path, and a malformed escape without throwing", async () => {
    const hook = await loadHook();
    for (const path of ["/%61dmin/login", "/admin%2Flogin", "/admin%2flogin", "/admin/%E0%A4%A", "/%41DMIN"]) expect(render(hook, path).csp, path).toMatch(/^script-src 'nonce-/);
    for (const path of ["/%E0%A4%A/admin", "/%61dministration"]) expect(render(hook, path).csp, path).toBeUndefined();
  });

  it("forbids caching the admin page", async () => {
    const { event } = render(await loadHook(), "/admin/login");
    expect(event.headers.get("cache-control")).toBe("no-store");
    expect(render(await loadHook(), "/en").event.headers.get("cache-control")).toBeUndefined();
  });

  it("sends its policy next to one the project set, not in place of it", async () => {
    const hook = await loadHook();
    const event: FakeEvent = { path: "/admin", headers: new Map([["content-security-policy", "img-src 'self'"]]), context: {} };
    const { csp } = render(hook, "/admin", event);
    expect(event.headers.get("content-security-policy")).toEqual(["img-src 'self'", adminPolicy(nonceOf(csp))]);
  });

  it("replaces its own policy when the page is rendered again for the same answer", async () => {
    const hook = await loadHook();
    const event: FakeEvent = { path: "/admin", headers: new Map([["content-security-policy", "img-src 'self'"]]), context: {} };
    render(hook, "/admin", event);
    const { html, csp } = render(hook, "/admin", event);
    expect(event.headers.get("content-security-policy")).toEqual(["img-src 'self'", adminPolicy(nonceOf(csp))]);
    expect(html.head.join("")).toContain(`nonce="${nonceOf(csp)}"`);

    const alone: FakeEvent = { path: "/admin", headers: new Map(), context: {} };
    render(hook, "/admin", alone);
    const again = render(hook, "/admin", alone).csp;
    expect(alone.headers.get("content-security-policy")).toBe(adminPolicy(nonceOf(again)));
  });

  it("leaves the site, the preview and paths that only start like the admin untouched", async () => {
    const hook = await loadHook();
    for (const path of ["/", "/en", "/_preview/anything", "/administration", "/api/admin/schema"]) {
      const { html, csp } = render(hook, path);
      expect(csp, path).toBeUndefined();
      expect(html, path).toEqual(shell());
    }
  });
});
