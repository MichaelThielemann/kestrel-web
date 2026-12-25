import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { missingReferenceFindings } from "./missingReferenceData";
import { docsAnchor } from "./ruleHelpers";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const model = {
  locales: ["de", "en"],
  types: {
    exhibits: { kind: "multi", fields: { name: { type: "text" }, panels: { type: "json" }, notes: { type: "json", localized: true }, raw: { type: "json" } } },
    offices: { kind: "multi", fields: { name: { type: "text" } } },
    settings: { kind: "single", fields: { navigation: { type: "json" } } },
  },
};

const fields = {
  picture: { type: "media" },
  office: { type: "relation", relation: { collection: "offices" } },
  other: { type: "relation", relation: { collection: "elsewhere" } },
  steps: { type: "repeater", options: { fields: { files: { type: "media", options: { multiple: true } }, offices: { type: "relation", relation: { collection: "offices", many: true } } } } },
};
const repeater = { type: "repeater", options: { fields } };
const collectionsUi = { exhibits: { fieldOverrides: { panels: repeater, notes: repeater } }, settings: { fieldOverrides: { navigation: repeater } } };

describe("files and entries the rows of a collection's repeater point at", () => {
  let root: string;
  let db: ReturnType<typeof createPersistenceSqlite>;

  beforeEach(async () => {
    root = tempDir("kestrel-missing-references-");
    db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
    await db.ensureCollection("exhibits", { name: "string", panels: "json", notes__de: "json", notes__en: "json", raw: "json" });
    await db.ensureCollection("offices", { name: "string" });
    await db.ensureCollection("settings", { navigation: "json" });
    await db.ensureCollection("media_items", { contentType: "string" });
    await db.createOne("media_items", { id: "file", contentType: "image/png" });
    await db.createOne("offices", { id: "office", name: "Archive" });
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("reports each row field whose file or entry does not exist, naming the documents and languages", async () => {
    await db.createOne("exhibits", { id: "e1", panels: [{ picture: "file", office: "office" }, { picture: "gone" }, { picture: "gone-too" }] });
    await db.createOne("exhibits", { id: "e2", panels: [{ steps: [{ files: ["file", "gone"], offices: ["office", "closed"] }] }], notes__en: [{ office: "closed" }] });
    const findings = await missingReferenceFindings(db, model, collectionsUi);
    expect(findings.map((f) => [f.id, f.severity, f.tier, f.where.path, f.message])).toEqual([
      ["data/missing-reference:exhibits.panels (picture)", "warning", "data", "exhibits.panels", '2 stored reference(s) in "exhibits.panels (picture)" point at a file that does not exist: e1'],
      ["data/missing-reference:exhibits.panels (steps.files)", "warning", "data", "exhibits.panels", '1 stored reference(s) in "exhibits.panels (steps.files)" point at a file that does not exist: e2'],
      ["data/missing-reference:exhibits.panels (steps.offices)", "warning", "data", "exhibits.panels", '1 stored reference(s) in "exhibits.panels (steps.offices)" point at an entry of "offices" that does not exist: e2'],
      ["data/missing-reference:exhibits.notes (office)", "warning", "data", "exhibits.notes", '1 stored reference(s) in "exhibits.notes (office)" point at an entry of "offices" that does not exist: e2 (en)'],
    ]);
    expect(findings[0]?.docs).toBe(docsAnchor("field-bounds-and-media-types"));
  });

  it("finds nothing for existing targets, a target the model does not have, empty values and a field that is no repeater", async () => {
    await db.createOne("exhibits", { id: "e1", panels: [{ picture: "file", office: "office", other: "gone" }, { picture: null, office: "" }, "text"], raw: [{ picture: "gone" }] });
    await db.createOne("settings", { id: "settings", navigation: [{ picture: "gone" }] });
    expect(await missingReferenceFindings(db, model, collectionsUi)).toEqual([]);
    expect(await missingReferenceFindings(db, model, undefined)).toEqual([]);
  });
});
