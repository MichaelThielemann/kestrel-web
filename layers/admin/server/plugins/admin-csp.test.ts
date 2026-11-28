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
  headers: Map<string, string>;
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

async function loadHook(): Promise<RenderHtml> {
  const module = await import("./admin-csp");
  if (!isPlugin(module.default)) throw new Error("the plugin does not export a function");
  let renderHtml: RenderHtml | undefined;
  module.default({ hooks: { hook: (name, handler) => { if (name === "render:html") renderHtml = handler; } } });
  if (renderHtml === undefined) throw new Error("the plugin registers no render:html hook");
  return renderHtml;
}

function render(hook: RenderHtml, path: string): { html: HtmlContext; csp: string | undefined } {
  const html = shell();
  const event: FakeEvent = { path, headers: new Map() };
  hook(html, { event });
  return { html, csp: event.headers.get("content-security-policy") };
}

function nonceOf(csp: string | undefined): string {
  const nonce = /'nonce-([^']+)'/.exec(csp ?? "")?.[1];
  if (nonce === undefined) throw new Error(`no nonce in ${String(csp)}`);
  return nonce;
}

function tags(html: HtmlContext, pattern: RegExp): string[] {
  return [...html.head, ...html.bodyPrepend, ...html.body, ...html.bodyAppend].flatMap((chunk) => chunk.match(pattern) ?? []);
}

describe("admin content security policy", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("defineNitroPlugin", (plugin: Plugin) => plugin);
    vi.stubGlobal("getRequestURL", (event: FakeEvent) => new URL(event.path, "http://localhost"));
    vi.stubGlobal("setResponseHeader", (event: FakeEvent, name: string, value: string) => event.headers.set(name, value));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends a nonce policy for scripts, plugins, the base URL and framing on every admin route", async () => {
    const hook = await loadHook();
    for (const path of ["/admin", "/admin/", "/admin/login", "/admin/pages/home?tab=seo"]) {
      const { csp } = render(hook, path);
      expect(csp, path).toBe(`script-src 'nonce-${nonceOf(csp)}' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`);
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

  it("leaves the site, the preview and paths that only start like the admin untouched", async () => {
    const hook = await loadHook();
    for (const path of ["/", "/en", "/_preview/anything", "/administration", "/api/admin/schema"]) {
      const { html, csp } = render(hook, path);
      expect(csp, path).toBeUndefined();
      expect(html, path).toEqual(shell());
    }
  });
});
