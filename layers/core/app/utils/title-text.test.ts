import { describe, expect, it } from "vitest";
import { titleText } from "./title-text";

const cpuMs = (run: () => void): number => {
  const before = process.cpuUsage();
  run();
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1000;
};

describe("titleText", () => {
  it("reads a title written as rich text as its words", () => {
    expect(titleText("<h1>Our <strong>story</strong></h1><p>since &amp; before</p>")).toBe("Our story since & before");
    expect(titleText("<p></p>")).toBe("");
  });

  it("keeps plain text as it is, angle brackets included", () => {
    expect(titleText("Using <dialog> well")).toBe("Using <dialog> well");
    expect(titleText("a < b > c")).toBe("a < b > c");
  });

  it("keeps a lone angle bracket in rich text, and what stands between it and the next tag", () => {
    expect(titleText("<p>a < b <strong>and</strong> c</p>")).toBe("a < b and c");
  });

  it.each(["<", "<br ", "<a "])("reads a title of many %j in the time its length takes", (part) => {
    const title = `<p>${part.repeat((1 << 16) / part.length)}</p>`;
    expect(cpuMs(() => titleText(title))).toBeLessThan(200);
  });

  it("answers nothing for a value that is no text", () => {
    expect(titleText(undefined)).toBe("");
    expect(titleText(3)).toBe("");
  });
});
