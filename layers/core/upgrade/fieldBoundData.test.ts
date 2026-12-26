import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { fieldBoundFindings } from "./fieldBoundData";
import { mediaTypeFindings } from "./mediaTypeData";
import { docsAnchor } from "./ruleHelpers";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const GALLERY = `<script setup lang="ts">
defineProps({
  poster: mediaField({ label: 'Poster', accept: 'image' }),
  clips: mediaField({ label: 'Clips', multiple: true, accept: ['video/*'] }),
  anything: mediaField({ label: 'Anything' }),
  rows: repeaterField({ label: 'Rows', fields: { icon: mediaField({ label: 'Icon', accept: 'image' }) } }),
})
defineBlock({ label: 'Gallery', slots: ['default'] })
</script>

<template><section><slot /></section></template>
`;

const model = {
  locales: ["de", "en"],
  defaultLocale: "de",
  types: {
    pages: {
      kind: "multi",
      fields: {
        slug: { type: "slug", localized: true },
        title: { type: "text", localized: true },
        score: { type: "number" },
        tags: { type: "json" },
        files: { type: "json" },
        body: { type: "json", localized: true },
        cover: { type: "ref", to: "media" },
        clip: { type: "ref", to: "media" },
      },
    },
  },
};

const collectionsUi = {
  pages: {
    fieldOverrides: {
      title: { options: { maxLength: 5 } },
      score: { options: { min: 1, max: 10 } },
      tags: { type: "repeater", options: { max: 2, fields: {} } },
      clip: { options: { accept: ["video/*"] } },
      files: { type: "media", options: { multiple: true, accept: "image" } },
    },
  },
};

function project(): string {
  const root = tempDir("kestrel-field-bounds-");
  dirs.push(root);
  for (const [file, content] of Object.entries({ "app/blocks/Gallery.vue": GALLERY })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  return root;
}

async function seeded(root: string, pages: Array<Record<string, unknown>>) {
  const db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
  await db.ensureCollection("pages", { slug__de: "string", slug__en: "string", title__de: "string", title__en: "string", score: "number", tags: "json", files: "json", body__de: "json", body__en: "json", cover: "string", clip: "string" });
  await db.ensureCollection("media_items", { contentType: "string", key: "string" });
  for (const [id, contentType] of [["img", "image/png"], ["pdf", "application/pdf"], ["vid", "video/mp4"]] as const) await db.createOne("media_items", { id, contentType, key: id });
  for (const page of pages) await db.createOne("pages", page);
  return db;
}

describe("stored collection values checked against their declared bounds", () => {
  it("reports text, number and list values outside the bound, per field with the documents and locales, as a warning", async () => {
    const root = project();
    const db = await seeded(root, [
      { id: "p1", title__de: "short", title__en: "far too long", score: 4, tags: [1, 2] },
      { id: "p2", title__de: "much too long", score: 11, tags: [1, 2, 3] },
      { id: "p3", title__de: "ok", score: 0, tags: [] },
    ]);
    try {
      const findings = await fieldBoundFindings(db, root, model, collectionsUi);
      expect(findings.map((f) => [f.id, f.severity, f.tier, f.where.path])).toEqual([
        ["data/field-bounds:pages.title", "warning", "data", "pages.title"],
        ["data/field-bounds:pages.score", "warning", "data", "pages.score"],
        ["data/field-bounds:pages.tags", "warning", "data", "pages.tags"],
      ]);
      expect(findings[0]?.message).toContain("at most 5 characters");
      expect(findings[0]?.message).toContain("p2 (de), p1 (en)");
      expect(findings[1]?.message).toContain("p2, p3");
      expect(findings[2]?.message).toContain("at most 2 items");
      expect(findings[2]?.message).toContain("p2");
      expect(findings[2]?.message).not.toContain("p1");
      expect(findings[0]?.docs).toBe(docsAnchor("field-bounds-and-media-types"));
    } finally {
      db.close();
    }
  });

  it("finds nothing when every value is within its bound or no field declares one", async () => {
    const root = project();
    const db = await seeded(root, [{ id: "p1", title__de: "short", score: 5, tags: [1] }]);
    try {
      expect(await fieldBoundFindings(db, root, model, collectionsUi)).toEqual([]);
      expect(await fieldBoundFindings(db, root, model, {})).toEqual([]);
    } finally {
      db.close();
    }
  });
});

describe("stored file references checked against the accept of their field", () => {
  it("reports a collection ref field and block props that hold a file of another type, naming the documents", async () => {
    const root = project();
    const gallery = (props: Record<string, unknown>) => ({ type: "gallery", props });
    const db = await seeded(root, [
      { id: "p1", cover: "pdf", clip: "vid", files: ["img", "pdf"], body__de: [gallery({ poster: "pdf", clips: ["vid", "img"], anything: "pdf" })] },
      { id: "p2", cover: "img", clip: "img", body__de: [gallery({ poster: "img", clips: ["vid"], rows: [{ icon: "img" }, { icon: "pdf" }] })], body__en: [{ type: "gallery", props: {}, slots: { default: [gallery({ poster: "pdf" })] } }] },
    ]);
    try {
      const findings = await mediaTypeFindings(db, root, model, collectionsUi);
      const byKey = Object.fromEntries(findings.map((f) => [f.id, f]));
      expect(Object.keys(byKey).sort()).toEqual([
        "data/media-type:pages.body (gallery.clips)",
        "data/media-type:pages.body (gallery.poster)",
        "data/media-type:pages.body (gallery.rows.icon)",
        "data/media-type:pages.clip",
        "data/media-type:pages.cover",
        "data/media-type:pages.files",
      ]);
      expect(byKey["data/media-type:pages.cover"]?.message).toContain("accepts image/*");
      expect(byKey["data/media-type:pages.cover"]?.message).toContain("p1");
      expect(byKey["data/media-type:pages.clip"]?.message).toContain("accepts video/*");
      expect(byKey["data/media-type:pages.clip"]?.message).toContain("p2");
      expect(byKey["data/media-type:pages.body (gallery.poster)"]?.message).toContain("p1 (de), p2 (en)");
      expect(byKey["data/media-type:pages.body (gallery.poster)"]?.where.path).toBe("pages.body");
      expect(byKey["data/media-type:pages.body (gallery.clips)"]?.message).toContain("p1 (de)");
      expect(byKey["data/media-type:pages.body (gallery.rows.icon)"]?.message).toContain("p2 (de)");
      expect(findings.every((f) => f.severity === "warning" && f.tier === "data" && f.rule === "data/media-type")).toBe(true);
    } finally {
      db.close();
    }
  });

  it("reports a file of another type in the rows of a collection's repeater, at any depth and in every language", async () => {
    const root = project();
    const rows = { icon: { type: "media", options: { accept: "image" } }, any: { type: "media" }, steps: { type: "repeater", options: { fields: { clips: { type: "media", options: { multiple: true, accept: ["video/*"] } } } } } };
    const shown = { pages: { fieldOverrides: { cover: { options: { accept: "any" } }, tags: { type: "repeater", options: { fields: rows } }, title: { type: "repeater", options: { fields: rows } } } } };
    const typed = { ...model, types: { pages: { ...model.types.pages, fields: { ...model.types.pages.fields, title: { type: "json", localized: true } } } } };
    const db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
    await db.ensureCollection("pages", { title__de: "json", title__en: "json", tags: "json", body__de: "json", body__en: "json", cover: "string", clip: "string" });
    await db.ensureCollection("media_items", { contentType: "string", key: "string" });
    for (const [id, contentType] of [["img", "image/png"], ["pdf", "application/pdf"], ["vid", "video/mp4"]] as const) await db.createOne("media_items", { id, contentType, key: id });
    await db.createOne("pages", { id: "p1", tags: [{ icon: "img", any: "pdf" }, { icon: "pdf", steps: [{ clips: ["vid"] }, { clips: ["vid", "img"] }] }] });
    await db.createOne("pages", { id: "p2", tags: [{ icon: "gone" }], title__en: [{ icon: "vid" }] });
    try {
      const findings = await mediaTypeFindings(db, root, typed, shown);
      expect(findings.map((f) => [f.id, f.where.path, f.message])).toEqual([
        ["data/media-type:pages.title (icon)", "pages.title", '1 stored file reference(s) in "pages.title (icon)" point at a file of a type the field does not accept (accepts image/*): p2 (en)'],
        ["data/media-type:pages.tags (icon)", "pages.tags", '1 stored file reference(s) in "pages.tags (icon)" point at a file of a type the field does not accept (accepts image/*): p1'],
        ["data/media-type:pages.tags (steps.clips)", "pages.tags", '1 stored file reference(s) in "pages.tags (steps.clips)" point at a file of a type the field does not accept (accepts video/*): p1'],
      ]);
    } finally {
      db.close();
    }
  });

  it("reports a file of another type in a field of a declared type, in the entry itself, in a row and in a block", async () => {
    const root = project();
    mkdirSync(join(root, "shared"), { recursive: true });
    writeFileSync(join(root, "shared", "field-types.ts"), 'export default { card: { storage: "json", schema: { type: "object", properties: { cover: { type: "string", "x-kestrel-ref": "media", "x-kestrel-accept": ["image/*"] } } } } };\n');
    const typed = { locales: ["de"], types: { pages: { kind: "multi", fields: { teaser: { type: "card" }, tags: { type: "json" } } } } };
    const db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
    await db.ensureCollection("pages", { teaser: "json", tags: "json" });
    await db.ensureCollection("media_items", { contentType: "string", key: "string" });
    await db.createOne("media_items", { id: "pdf", contentType: "application/pdf", key: "pdf" });
    await db.createOne("pages", { id: "p1", teaser: { cover: "pdf" }, tags: [{ card: { cover: "pdf" } }] });
    try {
      const findings = await mediaTypeFindings(db, root, typed, { pages: { fieldOverrides: { tags: { type: "repeater", options: { fields: { card: { type: "card" } } } } } } });
      expect(findings.map((f) => f.id)).toEqual(["data/media-type:pages.teaser", "data/media-type:pages.tags (card)"]);
    } finally {
      db.close();
    }
  });

  it("names the reason in a not-checked warning when the blocks cannot be read, and still reports the fields", async () => {
    const root = project();
    mkdirSync(join(root, "shared"), { recursive: true });
    writeFileSync(join(root, "shared", "field-types.ts"), "export default { oops");
    const db = await seeded(root, [{ id: "p1", cover: "pdf" }]);
    try {
      const findings = await mediaTypeFindings(db, root, model, collectionsUi);
      expect(findings.map((f) => f.id).sort()).toEqual(["data/media-type:not-checked", "data/media-type:pages.cover"]);
      expect(findings.find((f) => f.id.endsWith("not-checked"))?.message).toContain("were not checked");
    } finally {
      db.close();
    }
  });

  it("says that the server refuses a save only for a field whose files it checks, not for a json field shown as a single file", async () => {
    const root = project();
    const shown = { pages: { fieldOverrides: { tags: { type: "media", options: { accept: "image" } }, files: collectionsUi.pages.fieldOverrides.files } } };
    const db = await seeded(root, [{ id: "p1", cover: "pdf", tags: "pdf", files: ["pdf"], body__de: [{ type: "gallery", props: { poster: "pdf" } }] }]);
    try {
      const findings = await mediaTypeFindings(db, root, model, shown);
      expect(Object.fromEntries(findings.map((f) => [f.id.slice("data/media-type:".length), /the server refuses/.test(f.suggestion ?? "")]))).toEqual({ "pages.cover": true, "pages.tags": false, "pages.files": true, "pages.body (gallery.poster)": true });
    } finally {
      db.close();
    }
  });

  it("finds nothing when every file matches or the fields accept any file", async () => {
    const root = project();
    const db = await seeded(root, [{ id: "p1", cover: "img", clip: "vid", body__de: [{ type: "gallery", props: { poster: "img", clips: ["vid"], anything: "pdf" } }] }]);
    try {
      expect(await mediaTypeFindings(db, root, model, collectionsUi)).toEqual([]);
    } finally {
      db.close();
    }
  });

  it("answers nothing for a database without media", async () => {
    const root = project();
    const db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
    try {
      expect(await mediaTypeFindings(db, root, model, collectionsUi)).toEqual([]);
    } finally {
      db.close();
    }
  });
});
