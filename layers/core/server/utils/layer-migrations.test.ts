import { describe, expect, it } from "vitest";
import { KestrelBootError } from "@michaelthielemann/kestrel";
import type { Migration } from "@michaelthielemann/kestrel-contracts/migrations";
import { layerMigrationHint, layerMigrationsMode, withLayerMigrationHint, withLayerMigrations } from "./layer-migrations";

const MODULE = "@michaelthielemann/kestrel-migrations-default";
const own: Migration = { id: "2026-01-01-own", collection: "pages", up: () => null };
const layer: Migration = { id: "kestrel-web.block-time-of-day-pages", collection: "pages", up: () => null };

const restore = { name: "restorePageRevision", steps: ["authn.requireUser", "authz.require:pages.write", "revisions.restore:pages", "revisions.reportRestore"] };
const other = { name: "listPages", steps: ["authn.requireUser", "content.list:pages"] };

describe("the migrations mode of the layer", () => {
  it("is the value of KESTREL_MIGRATIONS when it is set", () => {
    expect(layerMigrationsMode({ KESTREL_MIGRATIONS: "apply" }, false)).toBe("apply");
    expect(layerMigrationsMode({ KESTREL_MIGRATIONS: "off" }, false)).toBe("off");
    expect(layerMigrationsMode({ KESTREL_MIGRATIONS: "check" }, true)).toBe("check");
  });

  it("is check in a production build and apply under nuxt dev without the variable", () => {
    expect(layerMigrationsMode({}, false)).toBe("check");
    expect(layerMigrationsMode({ KESTREL_MIGRATIONS: "" }, false)).toBe("check");
    expect(layerMigrationsMode({}, true)).toBe("apply");
  });

  it("refuses any other value, naming the variable", () => {
    expect(() => layerMigrationsMode({ KESTREL_MIGRATIONS: "now" }, false)).toThrow('KESTREL_MIGRATIONS must be "apply", "check" or "off", not "now"');
  });
});

describe("wiring the migrations of the layer", () => {
  it("returns everything as given without migrations", () => {
    const wiring = { modules: [{ use: "a" }], definitions: {}, pipelines: [restore] };
    expect(withLayerMigrations(wiring, undefined)).toBe(wiring);
    expect(withLayerMigrations(wiring, { migrations: [], mode: "check" })).toBe(wiring);
  });

  it("adds an entry of its own, in the given mode, when the project has none", () => {
    const wired = withLayerMigrations({ modules: [{ use: "a" }], definitions: {}, pipelines: [] }, { migrations: [layer], mode: "check" });
    expect(wired.modules).toEqual([{ use: "a" }, { use: MODULE, config: { migrations: [layer], mode: "check" } }]);
    expect(Object.keys(wired.definitions)).toEqual([MODULE]);
  });

  it("appends to the entry the project's migrations feature wrote, which keeps its mode", () => {
    const entry = { use: MODULE, defaults: { from: "preset", values: { migrations: [own], mode: "apply" } } };
    const [wired] = withLayerMigrations({ modules: [entry], definitions: {}, pipelines: [] }, { migrations: [layer], mode: "check" }).modules;
    expect(wired).toEqual({ use: MODULE, defaults: { from: "preset", values: { migrations: [own, layer], mode: "apply" } } });
  });

  it("appends to an entry written by hand, once, and keeps the mode it names", () => {
    const entry = { use: MODULE, config: { migrations: [own], mode: "check", chunk: 10 } };
    const [wired] = withLayerMigrations({ modules: [entry], definitions: {}, pipelines: [] }, { migrations: [layer], mode: "apply" }).modules;
    expect(wired).toEqual({ use: MODULE, config: { migrations: [own, layer], mode: "check", chunk: 10 } });
    const [again] = withLayerMigrations({ modules: [wired!], definitions: {}, pipelines: [] }, { migrations: [layer], mode: "apply" }).modules;
    expect(again).toEqual(wired);
  });

  it("runs the upgrade of a migrated collection after the restore of a revision, without the migrations feature", () => {
    const { pipelines } = withLayerMigrations({ modules: [], definitions: {}, pipelines: [restore, other] }, { migrations: [layer], mode: "check" });
    expect(pipelines[0]?.steps).toEqual(["authn.requireUser", "authz.require:pages.write", "revisions.restore:pages", "migrations.upgrade:pages", "revisions.reportRestore"]);
    expect(pipelines[1]).toBe(other);
  });

  it("leaves a restore pipeline that already upgrades, and one of another collection, as they are", () => {
    const upgraded = { ...restore, steps: [...restore.steps.slice(0, 3), "migrations.upgrade:pages", ...restore.steps.slice(3)] };
    const blog = { name: "restoreBlogRevision", steps: ["revisions.restore:blog"] };
    const wired = withLayerMigrations({ modules: [], definitions: {}, pipelines: [upgraded, blog] }, { migrations: [layer], mode: "check" }).pipelines;
    expect(wired[0]).toBe(upgraded);
    expect(wired[1]).toBe(blog);
  });
});

describe("the hint of a refused start", () => {
  const reason = 'migrations: 1 pending migration(s): kestrel-web.block-time-of-day-pages (pages) — set mode "apply" to run them';

  it("names both ways out when a migration of the layer is pending", () => {
    const hint = layerMigrationHint("migrations/default", reason) ?? "";
    expect(hint).toContain("kestrel update");
    expect(hint).toContain("KESTREL_MIGRATIONS=apply");
  });

  it("is none for pending migrations of the project alone and for any other module", () => {
    expect(layerMigrationHint("migrations/default", "migrations: 1 pending migration(s): 2026-01-01-own (pages) — set mode \"apply\" to run them")).toBeUndefined();
    expect(layerMigrationHint("authz/roles", reason)).toBeUndefined();
  });

  it("is appended to the boot error and leaves any other error as it is", () => {
    const hinted = withLayerMigrationHint(new KestrelBootError("migrations/default", reason, "setup-failed"));
    expect(hinted instanceof Error ? hinted.message : "").toContain("KESTREL_MIGRATIONS=apply");
    const plain = new Error("x");
    expect(withLayerMigrationHint(plain)).toBe(plain);
  });
});
