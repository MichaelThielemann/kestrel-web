import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp, toNodeListener } from "h3";
import { afterEach, describe, expect, it } from "vitest";
import { binaryResult, type Kestrel, type Route, type RunResult } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { createIndexFileHandler } from "./index-files";

const SITEMAP = "<urlset/>";
const ETAG = '"6b86b273"';

function answer(headers: Record<string, string>): RunResult {
  const result = { ...binaryResult(new TextEncoder().encode(SITEMAP), "application/xml; charset=utf-8", "sitemap.xml"), headers };
  return boundaryCast<RunResult>({ runId: "00000000-0000-4000-8000-000000000000", status: 200, result }, "host");
}

const route = (pipeline: string, segments: string[]): Route => ({ method: "GET", segments, pipeline });

let close: () => Promise<void> = () => Promise.resolve();
afterEach(() => close());

async function serve(headers: Record<string, string>): Promise<string> {
  const kestrel: Pick<Kestrel, "run" | "triggers"> = {
    run: (pipeline) => Promise.resolve(pipeline === "serveSitemapXml" ? answer(headers) : answer({})),
    triggers: { http: [route("serveSitemapXml", ["sitemap.xml"])], events: [], crons: [] },
  };
  const app = createApp();
  app.use(createIndexFileHandler(kestrel, { trustProxy: false, proxyHops: 1, trustedHeader: "", trustedProxies: [] }));
  const server = createServer(toNodeListener(app));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  return `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), "host").port}`;
}

describe("index files with If-None-Match", () => {
  it("answers a GET whose tag matches with an empty 304 that keeps the ETag and the cache header", async () => {
    const base = await serve({ etag: ETAG, "cache-control": "no-cache" });
    const res = await fetch(`${base}/sitemap.xml`, { headers: { "if-none-match": ETAG } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
    expect(res.headers.get("etag")).toBe(ETAG);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("content-type")).toBeNull();
  });

  it("matches one tag of a list, a weak tag and the star", async () => {
    const base = await serve({ etag: ETAG });
    for (const header of [`"other", ${ETAG}`, `W/${ETAG}`, "*"]) {
      expect((await fetch(`${base}/sitemap.xml`, { headers: { "if-none-match": header } })).status, header).toBe(304);
    }
  });

  it("answers a HEAD whose tag matches with a 304 and one that does not with a 200 and no body", async () => {
    const base = await serve({ etag: ETAG });
    expect((await fetch(`${base}/sitemap.xml`, { method: "HEAD", headers: { "if-none-match": ETAG } })).status).toBe(304);
    const plain = await fetch(`${base}/sitemap.xml`, { method: "HEAD", headers: { "if-none-match": '"other"' } });
    expect(plain.status).toBe(200);
    expect(plain.headers.get("etag")).toBe(ETAG);
    expect(await plain.text()).toBe("");
  });

  it("answers the file in full to a tag that does not match and to a request without one", async () => {
    const base = await serve({ etag: ETAG });
    for (const headers of [{ "if-none-match": '"other"' }, {}]) {
      const res = await fetch(`${base}/sitemap.xml`, { headers });
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(SITEMAP);
      expect(res.headers.get("content-type")).toContain("application/xml");
    }
  });

  it("answers 200 to an answer without an ETag whatever the request sends", async () => {
    const base = await serve({});
    const res = await fetch(`${base}/sitemap.xml`, { headers: { "if-none-match": "*" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SITEMAP);
  });
});
