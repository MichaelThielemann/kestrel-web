import { describe, expect, it } from "vitest";
import { siteDataProblem } from "./site-data";

const modules = (...names: string[]) => [{ use: "@michaelthielemann/kestrel-delivery-static", config: { types: {}, ...(names.length === 0 ? {} : { data: { collections: Object.fromEntries(names.map((name) => [name, { fields: ["name"] }])) } }) } }];
const data = (...names: string[]) => ({ collections: Object.fromEntries(names.map((name) => [name, {}])) });

describe("siteDataProblem", () => {
  it("accepts the same collections on both sides, and none on either", () => {
    expect(siteDataProblem(modules("team", "hours"), data("hours", "team"))).toEqual({});
    expect(siteDataProblem(modules(), data())).toEqual({});
    expect(siteDataProblem([], data())).toEqual({});
  });

  it("fails for a collection of shared/data.ts that no data file is written of", () => {
    const failure = "shared/data.ts names team, hours, but delivery-static writes no data files of them, so useCollectionData() finds no entries and the export refuses a page that lists them (fix: pass shared/data.ts as data to presetModuleConfig() and definePreset(), or take team, hours out of it)";
    expect(siteDataProblem(modules("blog"), data("team", "hours", "blog"))).toEqual({ failure });
    expect(siteDataProblem([], data("team", "hours"))).toEqual({ failure });
  });

  it("warns about data files of a collection shared/data.ts does not name", () => {
    expect(siteDataProblem(modules("team", "hours"), data("team"))).toEqual({
      warning: "delivery-static writes data files of hours, which shared/data.ts does not name, so useCollectionData() does not know their fields (fix: name hours in shared/data.ts and pass that file as data to presetModuleConfig() and definePreset())",
    });
  });
});
