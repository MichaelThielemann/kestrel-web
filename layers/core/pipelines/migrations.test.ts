import { describe, expect, it } from "vitest";
import type { PipelineEntry } from "@michaelthielemann/kestrel/definePipeline";
import { definePreset } from "./index";
import type { CollectionModel, Feature } from "./index";

const pages: CollectionModel = { kind: "multi", fields: { slug: { type: "slug", localized: true }, title: { localized: true }, body: { localized: true }, status: { localized: true } } };
const posts: CollectionModel = { kind: "multi", fields: { title: {} } };

const modules = [
  { use: "@michaelthielemann/kestrel-authn-multi" },
  { use: "@michaelthielemann/kestrel-authz-roles" },
  { use: "@michaelthielemann/kestrel-content-default" },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: { "pages.body": "x", "redirects.rules": "y" } } },
  { use: "@michaelthielemann/kestrel-media-default" },
  { use: "@michaelthielemann/kestrel-references-default" },
  { use: "@michaelthielemann/kestrel-links-default" },
  { use: "@michaelthielemann/kestrel-migrations-default" },
  { use: "@michaelthielemann/kestrel-events-inmemory" },
  { use: "@michaelthielemann/kestrel-events-direct" },
];

const REBUILD = "rebuildIndexesAfterMigrations";

function wiring(features: Feature[], collections: Record<string, CollectionModel>): { steps: readonly PipelineEntry[] | undefined; triggers: string[] } {
  const preset = definePreset({ modules, features, collections });
  return {
    steps: preset.pipelines.find((pipeline) => pipeline.name === REBUILD)?.steps,
    triggers: preset.triggers.filter((trigger) => "event" in trigger && trigger.event === "migrations.applied").map((trigger) => trigger.pipeline),
  };
}

describe("index rebuild after migrations", () => {
  it("rebuilds and rescans the reference index, then rebuilds the link index, on migrations.applied", () => {
    const { steps, triggers } = wiring(["migrations", "references", "links"], { pages });
    expect(steps).toEqual(["references.rebuild", "references.scan", "links.rebuild"]);
    expect(triggers).toEqual(expect.arrayContaining([REBUILD, "rebuildPathsAfterMigrations"]));
  });

  it("leaves the path rebuild after migrations as its own pipeline", () => {
    const preset = definePreset({ modules, features: ["migrations", "references", "links"], collections: { pages, posts } });
    const paths = preset.pipelines.find((pipeline) => pipeline.name === "rebuildPathsAfterMigrations")?.steps ?? [];
    expect(JSON.stringify(paths)).not.toMatch(/references\.|links\./);
  });

  it("holds only the steps of the index features that are enabled", () => {
    expect(wiring(["migrations", "references"], { pages }).steps).toEqual(["references.rebuild", "references.scan"]);
    expect(wiring(["migrations", "links"], { pages }).steps).toEqual(["links.rebuild"]);
  });

  it("composes neither pipeline nor trigger without an index feature or without migrations", () => {
    for (const features of [["migrations"], ["references", "links"]] satisfies Feature[][]) {
      const { steps, triggers } = wiring(features, { pages });
      expect(steps, features.join(",")).toBeUndefined();
      expect(triggers, features.join(",")).not.toContain(REBUILD);
    }
  });
});
