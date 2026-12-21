import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { pipelineSteps } from "@michaelthielemann/kestrel/definePipeline";
import { describe, expect, it } from "vitest";
import { checkPreset, definePreset } from "./index";
import type { Feature, Preset, PresetOptions } from "./index";

const CONTENT = "@michaelthielemann/kestrel-content-default";

type ModuleList = { use: string; config?: unknown }[];

function modulesFor(content: { use: string; config?: unknown } = { use: CONTENT, config: { trashRetentionDays: 30 } }, extra: ModuleList = []): ModuleList {
  return [
    { use: "@michaelthielemann/kestrel-authn-multi" },
    { use: "@michaelthielemann/kestrel-authz-roles" },
    content,
    { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: { "pages.body": "x" } } },
    { use: "@michaelthielemann/kestrel-events-inmemory" },
    { use: "@michaelthielemann/kestrel-ratelimit-memory" },
    { use: "@michaelthielemann/kestrel-events-direct" },
    ...extra,
  ];
}

const REVISIONS: ModuleList = [{ use: "@michaelthielemann/kestrel-revisions-default" }];
const collections = { news: { kind: "multi", fields: { title: { type: "text" }, body: { type: "text", localized: true } } } } as const;

function presetOf(features: readonly Feature[], over: Partial<PresetOptions> = {}): Preset {
  return definePreset({ modules: modulesFor(undefined, features.includes("revisions") ? REVISIONS : []), features: [...features], ...over });
}

function stepsOf(preset: Preset, name: string): unknown {
  return preset.pipelines.find((pipeline) => pipeline.name === name)?.steps;
}

describe("trash feature", () => {
  it("catches a delete in the same atomic group as the removal", () => {
    const preset = presetOf(["trash"]);
    expect(stepsOf(preset, "deletePage")).toEqual([
      "authn.requireUser", "authz.requireRole", "authz.require:pages.delete", { atomic: ["content.trash:pages", "content.remove:pages", "site.indexPath:pages"] }, "site.announcePaths", "events.emit:page.deleted", "events.relay",
    ]);
  });

  it("leaves a delete alone without the feature", () => {
    expect(JSON.stringify(stepsOf(presetOf([]), "deletePage"))).not.toContain("content.trash");
    expect(stepsOf(presetOf([]), "listPagesTrash")).toBeUndefined();
  });

  it("lists the trash for writers and restores through the import steps under the old id", () => {
    const preset = presetOf(["trash"]);
    expect(stepsOf(preset, "listPagesTrash")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:pages.write", "content.listTrash:pages"]);
    const restore = JSON.stringify(stepsOf(preset, "restorePageFromTrash"));
    for (const step of ["content.loadTrash:pages?kind=document", "content.planImport:pages", "site.planImport:pages", "content.requireRestorable:pages", "content.createWithId:pages", "content.dropTrash:pages", "events.emit:page.restored"]) expect(restore).toContain(step);
    expect(restore.indexOf("content.requireRestorable")).toBeLessThan(restore.indexOf("content.createWithId"));
    expect(restore).not.toContain("content.create:pages");
  });

  it("makes deleting for good, and emptying, need the delete permission", () => {
    const preset = presetOf(["trash"]);
    for (const name of ["purgePagesTrash", "emptyPagesTrash"]) expect(JSON.stringify(stepsOf(preset, name))).toContain("authz.require:pages.delete");
  });

  it("takes the version history along on a final delete only when revisions are recorded", () => {
    expect(JSON.stringify(stepsOf(presetOf(["trash"]), "purgePagesTrash"))).not.toContain("revisions.removeTrashed");
    const withHistory = presetOf(["trash", "revisions"]);
    for (const name of ["purgePagesTrash", "emptyPagesTrash", "purgeExpiredTrash"]) {
      expect(stepsOf(withHistory, name)).toEqual(expect.arrayContaining([{ atomic: ["revisions.removeTrashed:pages", "content.purgeTrash:pages"] }]));
    }
  });

  it("keeps the history of a delete in the trash instead of removing it", () => {
    const withHistory = JSON.stringify(stepsOf(presetOf(["trash", "revisions"]), "deletePage"));
    expect(withHistory).toContain("content.trash:pages");
    expect(withHistory).not.toContain("revisions.remove:pages");
    expect(JSON.stringify(stepsOf(presetOf(["revisions"]), "deletePage"))).toContain("revisions.remove:pages");
  });

  it("routes the trash below /admin/<collection>/trash and purges expired entries every night", () => {
    const triggers = presetOf(["trash"]).triggers;
    expect(triggers).toEqual(expect.arrayContaining([
      { http: "GET /admin/pages/trash", pipeline: "listPagesTrash" },
      { http: "POST /admin/pages/trash/purge", pipeline: "purgePagesTrash" },
      { http: "POST /admin/pages/trash/empty", pipeline: "emptyPagesTrash" },
      { http: "POST /admin/pages/trash/:entry/restore", pipeline: "restorePageFromTrash" },
      { cron: "10 4 * * *", pipeline: "purgeExpiredTrash" },
    ]));
  });

  it("takes removed translations into the trash and restores them with the update steps", () => {
    const preset = presetOf(["trash"], { collections });
    expect(JSON.stringify(stepsOf(preset, "deleteNewsTranslation"))).toContain("content.trashTranslation:news");
    const restore = JSON.stringify(stepsOf(preset, "restoreNewsTranslationFromTrash"));
    expect(restore).toContain("content.loadTrash:news?kind=translation");
    expect(restore).toContain("content.update:news");
    expect(restore).toContain("content.dropTrash:news");
    expect(preset.triggers).toContainEqual({ http: "POST /admin/news/trash/:entry/restore-translation", pipeline: "restoreNewsTranslationFromTrash" });
  });

  it("requires expectedUpdatedAt on the translation restore, like every content write", () => {
    const steps = pipelineSteps(presetOf(["trash"], { collections }).pipelines.find((pipeline) => pipeline.name === "restoreNewsTranslationFromTrash")?.steps ?? []);
    expect(steps.filter((step) => step.startsWith("content.update:"))).toEqual(["content.update:news?expectedUpdatedAt=required"]);
  });
});

describe("trash feature checks", () => {
  const modulesWithout: ModuleList = modulesFor({ use: CONTENT });

  it("refuses the feature when content-default has no trashRetentionDays", () => {
    const { problems } = checkPreset({ modules: modulesWithout, features: ["trash"] });
    expect(problems.map((problem) => problem.code)).toContain("preset/trash-needs-retention");
    expect(() => definePreset({ modules: modulesWithout, features: ["trash"] })).toThrow('feature "trash" needs "trashRetentionDays"');
  });

  it("warns about a retention without the feature, because deleting then still removes for good", () => {
    const { warnings } = checkPreset({ modules: modulesFor(), features: [] });
    expect(warnings.map((warning) => warning.code)).toContain("preset/trash-retention-without-feature");
  });

  it("is silent when the feature and the retention come together", () => {
    const { problems, warnings } = checkPreset({ modules: modulesFor(), features: ["trash"] });
    expect(problems.filter((problem) => problem.code.startsWith("preset/trash"))).toEqual([]);
    expect(warnings.filter((warning) => warning.code.startsWith("preset/trash"))).toEqual([]);
  });

  it("refuses the feature when no multi collection is left to catch", () => {
    const { problems } = checkPreset(boundaryCast<PresetOptions>({ modules: modulesFor(), features: ["trash"], collections: { site: { kind: "single", fields: {} } } }, "json"));
    expect(problems.map((problem) => problem.code)).toContain("preset/trash-without-collection");
  });

  it("reports an override that drops the trash step of a delete", () => {
    const { problems } = checkPreset({
      modules: modulesFor(),
      features: ["trash"],
      overrides: { deletePage: ["authn.requireUser", "authz.requireRole", "authz.require:pages.delete", { atomic: ["content.remove:pages"] }, "events.emit:page.deleted"] },
    });
    expect(problems.map((problem) => problem.code)).toContain("preset/override-drops-write-companion");
  });
});
