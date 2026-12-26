import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { redirectCacheControl } from "../layers/public/app/utils/site-redirect.ts";
import { compileRedirects, matchRedirect } from "../node_modules/@michaelthielemann/kestrel-redirects-default/dist/rules.js";
import { tempDir } from "../test-setup/temp-dir.ts";

const SCRIPT = fileURLToPath(new URL("../cli/redirects-to-nginx-map.mjs", import.meta.url));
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
    await Promise.all(running.splice(0).filter((child) => child.exitCode === null).map((child) => new Promise((resolve) => { child.once("exit", resolve); child.kill(); })));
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
    const refused = new Promise<never>((_resolve, reject) => { child.once("close", () => { reject(new Error(`nginx ended: ${log}`)); }); });
    const reached = async (): Promise<void> => {
      while (child.exitCode === null && (await get(socket, "/").catch(() => null)) === null) await setTimeout(50);
      if (child.exitCode !== null) await refused;
    };
    await Promise.race([refused, reached()]);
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

  function generate(dir: string, rules: readonly unknown[]): { out: string; messages: string[] } {
    const list = join(dir, "redirects.json");
    const out = join(dir, "redirects.conf");
    writeFileSync(list, JSON.stringify(rules));
    const run = spawnSync(process.execPath, [SCRIPT, list, out], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    return { out, messages: run.stderr.split("\n").filter((line) => line !== "") };
  }

  async function answers(dir: string, out: string): Promise<(path: string) => Promise<[number | undefined, string | undefined, string | undefined]>> {
    const lines = blocks("consuming-kestrel-web.md", "Redirects at the edge", "nginx").join("\n");
    const visit = await serve(dir, `include ${out};`, `${lines}\nlocation / { return 200 "page"; }`);
    return async (path) => {
      const { status, headers } = await visit(encodeURI(path));
      const location = headers.location === undefined ? undefined : Buffer.from(headers.location, "latin1").toString("utf8").replace(/^http:\/\/[^/]+/, "");
      return [status, location, headers["cache-control"]];
    };
  }

  it.skipIf(!present)("the generated map redirects as the server does, whatever an editor may store in a rule", async () => {
    const rules = compileRedirects([
      { from: "/regel/*", to: "/ziel/$1", status: "302" },
      { from: "/regel/a", to: "/nie" },
      { from: "/produkte/*/teil-*", to: "/waren/$2/$1", status: "307" },
      { from: "/archiv/**", to: "https://example.com/alt/$1", status: "308" },
      { from: "/größe/*", to: "/maß/$01" },
      { from: '/a"b', to: '/c"d' },
      { from: "/preis$5", to: "/kosten$" },
      { from: "/x$uri", to: "/y$uri/$foo$$" },
      { from: "/a;b", to: "/c;d" },
      { from: "/{a}", to: "/{b}/}" },
      { from: '/bruch"; } server { listen 1; }', to: '/ziel"; } server { listen 2; }' },
      { from: "/bruch'; }", to: "/ziel'; }" },
    ]);
    const paths = ["/regel/a", "/produkte/tisch/teil-7", "/archiv/2020/mai", "/größe/xl", '/a"b', "/preis$5", "/x$uri", "/a;b", "/{a}", '/bruch"; } server { listen 1; }', "/bruch'; }", "/a.b", "/seite"];
    const dir = tempDir("kestrel-nginx-map-");
    const { out, messages } = generate(dir, rules);
    const visit = await answers(dir, out);

    expect(messages).toEqual([]);
    const found = [];
    for (const path of paths) found.push([path, ...(await visit(path))]);
    expect(found).toEqual(paths.map((path) => {
      const hit = matchRedirect(rules, path);
      return hit === null ? [path, 200, undefined, undefined] : [path, hit.status, hit.target, undefined];
    }));
    expect(found.filter(([, status]) => status === 200).map(([path]) => path)).toEqual(["/a.b", "/seite"]);
  });

  it.skipIf(!present)("the generated map sends the header for a rule with maxAge", async () => {
    const [moved, rule] = compileRedirects([{ from: "/alt", to: "/neu" }, { from: "/fest", to: "/ziel" }]);
    const dir = tempDir("kestrel-nginx-map-");
    const visit = await answers(dir, generate(dir, [{ ...moved, maxAge: 3600 }, rule]).out);

    expect(await visit("/alt")).toEqual([301, "/neu", "private, max-age=3600"]);
    expect(await visit("/fest")).toEqual([301, "/ziel", undefined]);
  });

  it.each([
    ["a line break in the source", { from: "/a\nb" }, "from", "control-characters", '"/a\\nb": its source contains a control character'],
    ["a line break in the target", { to: "/z\nz" }, "to", "control-characters", '"/a": its target contains a control character'],
    ["a backslash in the source", { from: "/a\\b" }, "from", "backslash", '"/a\\\\b": its source contains a backslash'],
    ["a backslash in the target", { to: "/\\example.com" }, "to", "backslash", '"/a": its target contains a backslash'],
  ])("leaves out a rule with %s, which the server refuses to store, and says why", (_what, part, field, reason, message) => {
    const row = { from: "/a", to: "/z", ...part };
    expect(() => compileRedirects([row])).toThrow(expect.objectContaining({ field, reason }));

    const [kept] = compileRedirects([{ from: "/alt", to: "/neu" }]);
    const { out, messages } = generate(tempDir("kestrel-nginx-map-"), [{ from: row.from, pattern: `^${row.from}$`, target: row.to, status: 301 }, kept]);

    expect(messages).toEqual([`redirects-to-nginx-map: left out the redirect from ${message}. Fix: correct it under System → Redirects and run the script again.`]);
    const conf = readFileSync(out, "utf8");
    expect(conf.match(/^ {2}"~/gm)).toHaveLength(3);
    expect(conf.match(/^ {2}"~\^\/alt/gm)).toHaveLength(3);
  });

  it.skipIf(!present)("the generated map holds a target as long as nginx reads and leaves out a longer one", async () => {
    const rules = compileRedirects([{ from: "/lang", to: `/${"x".repeat(3997)}` }, { from: "/zu-lang", to: `/${"x".repeat(3998)}` }]);
    const dir = tempDir("kestrel-nginx-map-");
    const { out, messages } = generate(dir, rules);
    const visit = await answers(dir, out);

    expect(messages).toEqual([expect.stringContaining('"/zu-lang": its target is longer than nginx reads, 4000 bytes with its escapes')]);
    expect((await visit("/lang"))[1]).toHaveLength(3998);
    expect(await visit("/zu-lang")).toEqual([200, undefined, undefined]);
  });

  it("the script names what is missing or wrong in its call and writes nothing", () => {
    const dir = tempDir("kestrel-nginx-map-");
    const list = join(dir, "redirects.json");
    const out = join(dir, "redirects.conf");
    writeFileSync(list, "{}");
    const call = (...args: string[]) => {
      const { status, stderr } = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
      return [status, stderr.trim()];
    };

    expect(call(list)).toEqual([1, "redirects-to-nginx-map: a file name is missing. Usage: node redirects-to-nginx-map.mjs <redirects.json> <out.conf>"]);
    expect(call(list, out)).toEqual([1, `redirects-to-nginx-map: ${list} holds no list of redirects. Fix: name the redirects.json of the export.`]);
    expect(existsSync(out)).toBe(false);
  });
});
