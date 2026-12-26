import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { redirectCacheControl } from "../layers/public/app/utils/site-redirect.ts";
import { tempDir } from "../test-setup/temp-dir.ts";

const present = spawnSync("nginx", ["-v"]).status === 0;

function blocks(file: string, heading: string, language: string): string[] {
  const doc = readFileSync(fileURLToPath(new URL(`../docs/${file}`, import.meta.url)), "utf8");
  const start = doc.indexOf(`\n### ${heading}\n`);
  if (start === -1) throw new Error(`docs/${file} has no section "${heading}"`);
  const rest = doc.slice(start + 1);
  const end = rest.slice(3).search(/\n#{2,3} /);
  const section = end === -1 ? rest : rest.slice(0, end + 3);
  return [...section.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, "g"))].map((match) => match[1] ?? "");
}

interface Answer {
  status: number | undefined;
  headers: IncomingHttpHeaders;
}

describe("redirects behind the documented nginx configurations", () => {
  const running: ChildProcess[] = [];
  const origins: Server[] = [];

  afterEach(async () => {
    await Promise.all(running.splice(0).map((child) => new Promise((resolve) => { child.once("exit", resolve); child.kill(); })));
    for (const origin of origins.splice(0)) origin.close();
  });

  function get(socketPath: string, path: string): Promise<Answer> {
    return new Promise((resolve, reject) => {
      request({ socketPath, path, agent: false }, (response) => {
        response.resume();
        resolve({ status: response.statusCode, headers: response.headers });
      }).on("error", reject).end();
    });
  }

  async function serve(dir: string, http: string, server: string): Promise<(path: string) => Promise<Answer>> {
    const socket = join(dir, "nginx.sock");
    const conf = join(dir, "nginx.conf");
    const temp = ["client_body", "proxy", "fastcgi", "uwsgi", "scgi"].map((kind) => `${kind}_temp_path ${join(dir, kind)};`).join("\n");
    writeFileSync(conf, `daemon off;\npid ${join(dir, "nginx.pid")};\nerror_log stderr;\nevents {}\nhttp {\naccess_log off;\n${temp}\n${http}\nserver {\nlisten unix:${socket};\n${server}\n}\n}\n`);
    const child = spawn("nginx", ["-e", "stderr", "-c", conf], { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, NGINX_TEST_DIR: dir } });
    let log = "";
    child.stderr.on("data", (chunk) => { log += String(chunk); });
    running.push(child);
    await expect.poll(async () => {
      if (child.exitCode !== null) throw new Error(log);
      return (await get(socket, "/").catch(() => null)) !== null;
    }).toBe(true);
    return (path) => get(socket, path);
  }

  it.runIf(Boolean(process.env.CI))("finds nginx in CI", () => {
    expect(present, "the runner image has no nginx; install it in the workflow").toBe(true);
  });

  it.skipIf(!present)("the page cache keeps a redirect without maxAge and leaves the one of a moved page to the browser", async () => {
    const hits: Record<string, number> = {};
    const origin = createServer((incoming, response) => {
      const path = incoming.url ?? "";
      hits[path] = (hits[path] ?? 0) + 1;
      const cacheControl = redirectCacheControl({ to: "/neu", status: 301, ...(path === "/moved" ? { maxAge: 3600 } : {}) });
      response.writeHead(301, { location: "/neu", ...(cacheControl === null ? {} : { "cache-control": cacheControl }) }).end();
    });
    origins.push(origin);
    await new Promise<void>((resolve) => { origin.listen(0, "127.0.0.1", resolve); });
    const address = origin.address();
    const port = typeof address === "object" ? address?.port : undefined;
    const dir = tempDir("kestrel-nginx-cache-");
    const [http, server] = blocks("deployment.md", "Cache the rendered site", "nginx");
    const visit = await serve(
      dir,
      `limit_req_zone $binary_remote_addr zone=api:1m rate=5r/s;\n${(http ?? "").replace("/var/cache/nginx/mysite", join(dir, "cache"))}`,
      (server ?? "").replaceAll("127.0.0.1:8080", `127.0.0.1:${String(port)}`),
    );

    const rule = [await visit("/rule"), await visit("/rule")];
    const moved = [await visit("/moved"), await visit("/moved")];

    expect(rule.map(({ status, headers }) => [status, headers["x-cache-status"], headers["cache-control"]])).toEqual([[301, "MISS", undefined], [301, "HIT", undefined]]);
    expect(moved.map(({ status, headers }) => [status, headers["x-cache-status"], headers["cache-control"]])).toEqual([[301, "MISS", "private, max-age=3600"], [301, "MISS", "private, max-age=3600"]]);
    expect(hits).toMatchObject({ "/rule": 1, "/moved": 2 });
  });

  it.skipIf(!present)("the generated map redirects by the first rule that matches and sends the header for a rule with maxAge", async () => {
    const dir = tempDir("kestrel-nginx-map-");
    const script = join(dir, "redirects-to-nginx-map.mjs");
    const list = join(dir, "redirects.json");
    const out = join(dir, "redirects.conf");
    writeFileSync(script, blocks("consuming-kestrel-web.md", "Redirects at the edge", "js").find((block) => block.startsWith("// redirects-to-nginx-map.mjs")) ?? "");
    writeFileSync(list, JSON.stringify([
      { from: "/regel/*", pattern: "^/regel/([^/]+)$", target: "/ziel/$1", status: 302 },
      { from: "/regel/a", pattern: "^/regel/a$", target: "/nie", status: 301, maxAge: 3600 },
      { from: "/alt", pattern: "^/alt$", target: "/neu", status: 301, maxAge: 3600 },
      { from: "/fest", pattern: "^/fest$", target: "https://example.com/x", status: 308 },
    ]));
    const generated = spawnSync(process.execPath, [script, list, out], { encoding: "utf8" });
    expect(generated.stderr).toBe("");
    const visit = await serve(dir, `include ${out};`, `${blocks("consuming-kestrel-web.md", "Redirects at the edge", "nginx").join("\n")}\nlocation / { return 200 "page"; }`);
    const answer = async (path: string) => {
      const { status, headers } = await visit(path);
      return [status, headers.location?.replace(/^http:\/\/[^/]+/, ""), headers["cache-control"]];
    };

    expect(await answer("/regel/a")).toEqual([302, "/ziel/a", undefined]);
    expect(await answer("/alt")).toEqual([301, "/neu", "private, max-age=3600"]);
    expect(await answer("/fest")).toEqual([308, "https://example.com/x", undefined]);
    expect(await answer("/seite")).toEqual([200, undefined, undefined]);
  });
});
