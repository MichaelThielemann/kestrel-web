import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDataModel } from "./load";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "__fixtures__");

describe("loadDataModel", () => {
  it("reads shared/model.ts's contentModel: every field's localized flag and stored type, and the project's locales", async () => {
    const model = await loadDataModel(resolve(FIXTURES, "site-3.0"));
    expect(model?.locales).toEqual(["en", "de"]);
    expect(model?.types.pages?.fields.title).toEqual({ localized: true, type: "string" });
    expect(model?.types.pages?.fields.slug).toEqual({ localized: true, type: "string" });
    expect(model?.types.pages?.fields.parent).toEqual({ localized: false, type: "string" });
    expect(model?.types.redirects?.fields.rules).toEqual({ localized: false, type: "json" });
  });

  it("gives each field the type content-default stores it as, and none to a field of a type it does not know", async () => {
    const root = mkdtempSync(join(tmpdir(), "kestrel-data-model-"));
    try {
      mkdirSync(join(root, "shared"));
      const types = { events: { kind: "multi", fields: { starts: { type: "date" }, seats: { type: "number" }, open: { type: "boolean" }, notes: { type: "richtext", localized: true }, odd: { type: "colour" } } } };
      writeFileSync(join(root, "shared", "model.ts"), `export const contentModel = ${JSON.stringify({ locales: ["en"], defaultLocale: "en", types })};\n`);
      const model = await loadDataModel(root);
      expect(model?.types.events?.fields).toEqual({
        starts: { localized: false, type: "number" },
        seats: { localized: false, type: "number" },
        open: { localized: false, type: "boolean" },
        notes: { localized: true, type: "string" },
        odd: { localized: false },
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("returns undefined when the project has no shared/model.ts", async () => {
    const model = await loadDataModel(resolve(FIXTURES, "does-not-exist"));
    expect(model).toBeUndefined();
  });

  it("sets file to shared/model.ts under the root it was called with, not a scratch path", async () => {
    const root = resolve(FIXTURES, "site-3.0");
    const model = await loadDataModel(root);
    expect(model?.file).toBe(resolve(root, "shared", "model.ts"));
  });

  it("names every routed collection with the live status of its workflow, and the default locale", async () => {
    const model = await loadDataModel(resolve(FIXTURES, "site-3.0"));
    expect(model?.routes).toEqual({ pages: { slugField: "slug", parentField: "parent", liveWhen: { status: "published" } } });
    expect(model?.mounts).toBeUndefined();
    expect(model?.defaultLocale).toBe("en");
  });
});
