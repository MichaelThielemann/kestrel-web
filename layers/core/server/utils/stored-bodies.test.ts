import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Kestrel } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { PERSISTENCE, type Persistence } from "@michaelthielemann/kestrel-contracts/persistence";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { blockSchema } from "../../block-schema";
import { warnAboutStoredBodies } from "./stored-bodies";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const schema = blockSchema([{ name: "hero", fields: { heading: { type: "text" } } }]);
const types = {
  pages: { kind: "multi", fields: { body: { type: "json", localized: true } } },
  news: { kind: "multi", mount: true, fields: { body: { type: "json" } } },
};

async function seeded(rows: Record<string, Array<Record<string, unknown>>>): Promise<{ db: ReturnType<typeof createPersistenceSqlite>; root: string }> {
  const root = mkdtempSync(join(tmpdir(), "kestrel-stored-bodies-"));
  dirs.push(root);
  const db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
  await db.ensureCollection("pages", { body__de: "json", body__en: "json" });
  await db.ensureCollection("news", { body: "json" });
  for (const [collection, list] of Object.entries(rows)) for (const row of list) await db.createOne(collection, row);
  return { db, root };
}

function host(db: Persistence | undefined): Pick<Kestrel, "contracts"> {
  return boundaryCast<Pick<Kestrel, "contracts">>({ contracts: { find: (contract: unknown) => (contract === PERSISTENCE ? db : undefined), names: () => [] } }, "host");
}

function logger() {
  return { warn: vi.fn(), error: vi.fn() };
}

describe("the boot check of stored page bodies", () => {
  it("warns once with the number of documents whose body does not match the bundled block schema", async () => {
    const { db, root } = await seeded({
      pages: [
        { id: "p1", body__de: [{ type: "banner" }], body__en: [{ type: "hero", props: { subtitle: "x" } }] },
        { id: "p2", body__de: [{ type: "hero", props: { heading: "Hi" } }] },
      ],
      news: [{ id: "n1", body: [{ type: "teaser" }] }],
    });
    const log = logger();
    try {
      await warnAboutStoredBodies(host(db), { bundle: { mode: "inline", schemas: { "pages.body": schema } }, types, locales: ["de", "en"], root, logger: log });
      expect(log.warn).toHaveBeenCalledTimes(1);
      expect(log.warn.mock.calls[0]?.[0]).toContain("2 stored document(s)");
      expect(log.warn.mock.calls[0]?.[1]).toEqual({ documents: 2, collections: ["pages", "news"] });
      expect(log.error).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });

  it("does not check a mounted collection with its own bundled schema", async () => {
    const { db, root } = await seeded({ news: [{ id: "n1", body: [{ type: "teaser" }] }] });
    const log = logger();
    try {
      await warnAboutStoredBodies(host(db), { bundle: { mode: "inline", schemas: { "pages.body": schema, "news.body": {} } }, types, locales: ["de", "en"], root, logger: log });
      expect(log.warn).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });

  it("warns nothing when every stored body matches", async () => {
    const { db, root } = await seeded({ pages: [{ id: "p1", body__de: [{ type: "hero", props: { heading: "Hi" } }], body__en: null }] });
    const log = logger();
    try {
      await warnAboutStoredBodies(host(db), { bundle: { mode: "inline", schemas: { "pages.body": schema } }, types, locales: ["de", "en"], root, logger: log });
      expect(log.warn).not.toHaveBeenCalled();
      expect(log.error).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });

  it("reads nothing when the bundle has no pages.body", async () => {
    const find = vi.fn();
    const log = logger();
    await warnAboutStoredBodies(boundaryCast<Pick<Kestrel, "contracts">>({ contracts: { find, names: () => [] } }, "host"), { bundle: { mode: "inline", schemas: {} }, types, locales: [], root: "/", logger: log });
    expect(find).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("logs a check that fails and resolves instead of throwing", async () => {
    const { db, root } = await seeded({ pages: [{ id: "p1", body__de: [{ type: "banner" }] }] });
    const log = logger();
    try {
      await expect(warnAboutStoredBodies(host(db), { bundle: { mode: "inline", schemas: { "pages.body": { type: 12 } } }, types, locales: ["de"], root, logger: log })).resolves.toBeUndefined();
      expect(log.error).toHaveBeenCalledTimes(1);
      expect(log.error.mock.calls[0]?.[0]).toContain("could not be checked");
      expect(log.warn).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });
});
