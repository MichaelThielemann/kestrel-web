import { describe, expect, it } from "vitest";
import { titleText } from "./title-text";

describe("titleText", () => {
  it("reads a title written as rich text as its words", () => {
    expect(titleText("<h1>Our <strong>story</strong></h1><p>since &amp; before</p>")).toBe("Our story since & before");
    expect(titleText("<p></p>")).toBe("");
  });

  it("keeps plain text as it is, angle brackets included", () => {
    expect(titleText("Using <dialog> well")).toBe("Using <dialog> well");
    expect(titleText("a < b > c")).toBe("a < b > c");
  });

  it("answers nothing for a value that is no text", () => {
    expect(titleText(undefined)).toBe("");
    expect(titleText(3)).toBe("");
  });
});
