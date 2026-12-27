import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCEPTED, compareAccepted } from "./accepted-axe-findings";

const accepted = { "color-contrast": { "UI/Box": ["Locked"] } };
const finding = (over: Partial<{ story: string; theme: string; rule: string }> = {}) => ({ story: "UI/Box / Locked", theme: "light", rule: "color-contrast", ...over });

describe("the accepted findings of the component catalogue", () => {
  it("let a run pass that has exactly them", () => {
    expect(compareAccepted([finding(), finding({ theme: "dark" })], ["light", "dark"], accepted)).toEqual({ unexpected: [], gone: [] });
  });

  it("hold for their rule and their story only", () => {
    const others = [finding({ rule: "aria-hidden-focus" }), finding({ story: "UI/Box / Open" }), finding({ story: "UI/Card / Locked" })];
    expect(compareAccepted([finding(), ...others], ["light"], accepted)).toEqual({ unexpected: others, gone: [] });
  });

  it("are named once they no longer occur, in one theme too", () => {
    expect(compareAccepted([finding()], ["light", "dark"], accepted)).toEqual({ unexpected: [], gone: [finding({ theme: "dark" })] });
  });

  it("have their reason in the architecture documentation", () => {
    const text = readFileSync(fileURLToPath(new URL("../docs/architecture.md", import.meta.url)), "utf8");
    for (const [rule, titles] of Object.entries(ACCEPTED)) {
      expect(text).toContain(`\`${rule}\``);
      for (const title of Object.keys(titles)) expect(text, title).toContain(`\`KestrelUi${title.split("/").pop() ?? ""}\``);
    }
  });
});
