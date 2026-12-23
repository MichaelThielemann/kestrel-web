import { describe, expect, it } from "vitest";
import { countedProblemsReason, renderFailureOf, renderProblemsReason, shortMessage, type RenderProblem } from "./static-marker.ts";

const block = (position: string, message = "boom"): RenderProblem => ({ kind: "error", type: "hero", id: `b${position}`, position, message });

describe("the short form of an error message", () => {
  it("keeps the first line, without the paths of server files", () => {
    expect(shortMessage("Cannot find module '/srv/app/.output/server/chunks/x.mjs:12:3'\n    at load (/srv/app/a.js:1:2)")).toBe("Cannot find module '[server file]'");
    expect(shortMessage("ENOENT: file:///srv/site/data/kestrel.sqlite missing")).toBe("ENOENT: [server file] missing");
    expect(shortMessage("C:\\site\\server\\index.mjs failed")).toBe("[server file] failed");
  });

  it("keeps an address, a page path and a property path", () => {
    for (const text of ["connect ECONNREFUSED 127.0.0.1:9", "GET /api/news/latest answered 500", "Cannot read properties of undefined (reading 'text')"]) expect(shortMessage(text)).toBe(text);
  });

  it("cuts user info, query and fragment from addresses and keeps the rest", () => {
    expect(shortMessage('[GET] "https://reader:s3cret@api.example/v1/news?key=abc&page=2#token=x": 500 Server Error')).toBe('[GET] "https://api.example/v1/news": 500 Server Error');
    expect(shortMessage("connect postgres://app:pa?ss@db:5432/site failed")).not.toMatch(/pa\?ss|app:/);
    expect(shortMessage('[GET] "/api/offers?token=abc": 503')).toBe('[GET] "/api/offers": 503');
    expect(shortMessage('[GET] "https://api.example/v1?q=two words&key=abc": 500')).toBe('[GET] "https://api.example/v1": 500');
    expect(shortMessage("Failed to parse URL from https://app:p/w@api.example/")).toBe("Failed to parse URL from [address]");
    for (const text of ['[GET] "https://api.example:8443/v1/feed.json": 404', "what is this? = nothing", "a ?? b.c is undefined"]) expect(shortMessage(text)).toBe(text);
  });

  it("stays fast for a long message without a line break", () => {
    for (const part of ["/a", "a", "https://a/", "?a", '"https://a', "/a.b", "a:", "\\a.js"]) {
      const started = performance.now();
      expect(shortMessage(part.repeat(200_000 / part.length)).length).toBeLessThanOrEqual(200);
      expect(performance.now() - started).toBeLessThan(200);
    }
  });

  it("cuts no secret in half at its own limit", () => {
    expect(shortMessage(`https://api.example/?${"k".repeat(950)} https://app:12345678901234567890@api.example/`)).not.toMatch(/app:/);
  });

  it("cuts a long message and names a missing one", () => {
    expect(shortMessage("x".repeat(500))).toHaveLength(200);
    expect(shortMessage("")).toBe("no message");
    expect(shortMessage(undefined)).toBe("no message");
  });
});

describe("a render failure read back from its stored reason", () => {
  it("names each block with its kind, type, id and position, and what was asked for in vain", () => {
    const reason = renderProblemsReason("/a", [
      block("3"),
      { ...block("4", "connect ECONNREFUSED"), cause: "source" },
      { kind: "unknown", type: 'odd "type"', position: "1.left.2" },
      { kind: "request", type: 'media "m1"', message: "x" },
      { kind: "request", type: 'media "m2"', message: "x" },
      { kind: "request", type: 'site settings "de"', message: "x" },
    ]);
    expect(renderFailureOf(reason)).toEqual({
      blocks: [
        { kind: "error", type: "hero", id: "b3", position: "3" },
        { kind: "source", type: "hero", id: "b4", position: "4" },
        { kind: "unknown", type: 'odd "type"', position: "1.left.2" },
      ],
      requests: ["media", "site settings"],
      others: 0,
    });
  });

  it("tells an error of the layout from a source it could not read", () => {
    const outside = (problem: Partial<RenderProblem>) => renderFailureOf(renderProblemsReason("/a", [{ kind: "page", type: "", message: "x", ...problem }]));
    expect(outside({})).toEqual({ blocks: [], outside: "layout", requests: [], others: 0 });
    expect(outside({ cause: "source" })).toEqual({ blocks: [], outside: "source", requests: [], others: 0 });
  });

  it("gives each kind of problem its fix", () => {
    const reason = renderProblemsReason("/a", [block("1"), { ...block("2"), cause: "source" }, { kind: "unknown", type: "old" }]);
    expect(reason.split("\n")).toEqual([
      '/a: Block "hero" (position 1, id b1) failed to render: boom',
      'Block "hero" (position 2, id b2) could not read its data source: boom',
      'Block "old" has no component in app/blocks/',
    ]);
  });

  it("names ten problems and counts the rest", () => {
    const reason = renderProblemsReason("/a", Array.from({ length: 13 }, (_, index) => block(String(index + 1))));
    expect(reason.split("\n")).toHaveLength(11);
    expect(renderFailureOf(reason)).toMatchObject({ others: 3 });
    expect(renderFailureOf(reason)?.blocks).toHaveLength(10);
  });

  it("takes a line break in an error message for no further block", () => {
    const reason = renderProblemsReason("/a", [block("1", 'x\nBlock "fake" (position 9) failed to render: y')]);
    expect(renderFailureOf(reason)?.blocks).toEqual([{ kind: "error", type: "hero", id: "b1", position: "1" }]);
  });

  it("reads the count from a reason without names, in both wordings", () => {
    expect(renderFailureOf(countedProblemsReason("/a", "2"))).toEqual({ blocks: [], requests: [], others: 2 });
    expect(renderFailureOf("renderer/nuxt: /a rendered without 3 block(s) that threw or have no component in app/blocks/; the server log names them")).toEqual({ blocks: [], requests: [], others: 3 });
  });

  it("finds nothing in any other reason", () => {
    for (const reason of ["renderer/nuxt: /a responded 404", "", null, undefined]) expect(renderFailureOf(reason)).toBeUndefined();
  });
});
