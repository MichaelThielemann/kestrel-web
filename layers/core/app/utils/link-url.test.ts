import { describe, expect, it } from "vitest";
import { safeLinkUrl } from "./link-url";

const cpuMs = (run: () => void): number => {
  const before = process.cpuUsage();
  run();
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1000;
};

describe("safeLinkUrl", () => {
  it("reads a target as a browser does: without the spaces and control characters around it and the line breaks in it", () => {
    expect(safeLinkUrl("\u0000 \t https://example.com/a\n/b \r\n\u001f ")).toBe("https://example.com/a/b");
    expect(safeLinkUrl("/team \u00a0")).toBe("/team \u00a0");
    expect(safeLinkUrl("/a b")).toBe("/a b");
  });

  it.each(["javascript:alert(1)", " java\nscript:alert(1)", "", "   ", "team"])("answers null for %j", (url) => {
    expect(safeLinkUrl(url)).toBeNull();
  });

  it("reads a target with a long run of spaces inside in the time its length takes", () => {
    const url = `https://example.com/${" ".repeat(1 << 16)}b`;
    expect(cpuMs(() => { expect(safeLinkUrl(url)).toBe(url); })).toBeLessThan(500);
  });
});
