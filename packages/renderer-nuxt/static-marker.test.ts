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

  it("cuts a long message and names a missing one", () => {
    expect(shortMessage("x".repeat(500))).toHaveLength(200);
    expect(shortMessage("")).toBe("no message");
    expect(shortMessage(undefined)).toBe("no message");
  });
});

describe("a render failure read back from its stored reason", () => {
  it("names each block with its kind, type, id and position", () => {
    const reason = renderProblemsReason("/a", [block("3"), { kind: "unknown", type: 'odd "type"', position: "1.left.2" }, { kind: "page", type: "", message: "x" }, { kind: "request", type: "media", message: "x" }]);
    expect(renderFailureOf(reason)).toEqual({
      blocks: [
        { kind: "error", type: "hero", id: "b3", position: "3" },
        { kind: "unknown", type: 'odd "type"', position: "1.left.2" },
      ],
      outside: true,
      others: 1,
    });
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
    expect(renderFailureOf(countedProblemsReason("/a", "2"))).toEqual({ blocks: [], outside: false, others: 2 });
    expect(renderFailureOf("renderer/nuxt: /a rendered without 3 block(s) that threw or have no component in app/blocks/; the server log names them")).toEqual({ blocks: [], outside: false, others: 3 });
  });

  it("finds nothing in any other reason", () => {
    for (const reason of ["renderer/nuxt: /a responded 404", "", null, undefined]) expect(renderFailureOf(reason)).toBeUndefined();
  });
});
