import type { PresetEntry, Feature } from "../index";
import { bulkQueueConfig, definePreset, featureOrder, presetBulkConfig } from "../index";
import { defineFieldTypes } from "../../field-types";
import { contentTypes } from "../../../../playground/shared/model";
import { syntheticContentTypes } from "./synthetic-collections";

export const EXPORT_DIR = "<exportDir>";

export const fieldTypes = defineFieldTypes({
  color: { storage: "text", schema: { type: "string", pattern: "^#[0-9a-f]{6}$" }, empty: "#2266cc" },
});

export const allFeatures: readonly Feature[] = featureOrder.filter((feature) => feature !== "migrations" && feature !== "eventsQueue" && feature !== "workflow" && feature !== "transfer");

const mediaModule = { use: "@michaelthielemann/kestrel-media-default", config: { trashRetentionDays: 30, replaceOriginals: true } };

export const allModules = [
  { use: "@michaelthielemann/kestrel-blobstore-filesystem" },
  { use: "@michaelthielemann/kestrel-replication-sqlite", config: { siteId: "test-site" } },
  { use: "@michaelthielemann/kestrel-persistence-sqlite" },
  { use: "@michaelthielemann/kestrel-sanitize-svg" },
  mediaModule,
  { use: "@michaelthielemann/kestrel-images-default" },
  { use: "@michaelthielemann/kestrel-authn-multi" },
  { use: "@michaelthielemann/kestrel-authz-roles" },
  { use: "@michaelthielemann/kestrel-content-default", config: { trashRetentionDays: 30 } },
  { use: "@michaelthielemann/kestrel-references-default", config: { schemas: { "pages.body": "x", "redirects.rules": "y" } } },
  { use: "@michaelthielemann/kestrel-links-default" },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: { "pages.body": "x", "pages.seo": "s", "blog.seo": "s", "redirects.rules": "y", "departments.floor": "z", "team.bio": "z" } } },
  { use: "@michaelthielemann/kestrel-renderer-nuxt" },
  { use: "@michaelthielemann/kestrel-delivery-static" },
  { use: "@michaelthielemann/kestrel-redirects-default", config: { waitForDelivery: true } },
  { use: "@michaelthielemann/kestrel-audit-persistence", config: { retentionDays: 365 } },
  { use: "@michaelthielemann/kestrel-events-inmemory" },
  { use: "@michaelthielemann/kestrel-events-direct" },
  { use: "@michaelthielemann/kestrel-ratelimit-memory" },
  { use: "@michaelthielemann/kestrel-insights" },
  { use: "@michaelthielemann/kestrel-revisions-default" },
  { use: "@michaelthielemann/kestrel-mfa-totp", config: { secretKey: "5a".repeat(32) } },
  { use: "@michaelthielemann/kestrel-presence-memory" },
  { use: "@michaelthielemann/kestrel-inbox-default", config: { types: ["account.passwordSet", "account.updated", "account.secondFactorReset", "workflow.missed", "bulk.finished"] } },
  { use: "@michaelthielemann/kestrel-bulk-default", config: presetBulkConfig({ features: allFeatures, collections: contentTypes, modules: [mediaModule] }) },
];

const workflowModule = { use: "@michaelthielemann/kestrel-workflow-default", config: { collections: { pages: "default", blog: "default" } } };
const workflowFeatures: readonly Feature[] = [...allFeatures, "workflow"];

export const syntheticModules = [
  { use: "@michaelthielemann/kestrel-redirects-default" },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: { "redirects.rules": "y" } } },
  { use: "@michaelthielemann/kestrel-migrations-default" },
  { use: "@michaelthielemann/kestrel-events-inmemory" },
  { use: "@michaelthielemann/kestrel-events-direct" },
  { use: "@michaelthielemann/kestrel-ratelimit-memory" },
];
export const syntheticFeatures: readonly Feature[] = ["redirects", "migrations"];

export const queuedModules: { use: string; config?: unknown }[] = allModules
  .filter((entry) => entry.use !== "@michaelthielemann/kestrel-events-direct")
  .map((entry): { use: string; config?: unknown } => (entry.use === "@michaelthielemann/kestrel-delivery-static" ? { ...entry, config: { dependencies: { render: "events" } } } : entry))
  .concat([{ use: "@michaelthielemann/kestrel-events-queue", config: { lanes: { pages: ["republishOutput", "refreshLlms"], indexes: ["refreshIndexes"], variants: ["generateImageVariants", "refreshImageVariants"], ...bulkQueueConfig(presetBulkConfig({ features: allFeatures, collections: contentTypes, modules: [mediaModule] })).lanes } } }]);
export const queuedFeatures: readonly Feature[] = [...allFeatures, "eventsQueue"];

export type GoldenPreset = ReturnType<typeof definePreset>;

export interface GoldenOutput {
  pipelines: Record<string, PresetEntry<string>[]>;
  triggers: unknown[];
}

export interface GoldenCase {
  name: string;
  file: string;
  preset: () => GoldenPreset;
}

export const goldenCases: readonly GoldenCase[] = [
  {
    name: "playground",
    file: "playground.json",
    preset: () => definePreset({ modules: allModules, features: allFeatures, collections: contentTypes, fieldTypes, exportDir: EXPORT_DIR }),
  },
  {
    name: "without-images",
    file: "without-images.json",
    preset: () => {
      const modules = allModules.filter((entry) => entry.use !== "@michaelthielemann/kestrel-images-default");
      const features = allFeatures.filter((feature) => feature !== "images");
      return definePreset({ modules, features, collections: contentTypes, fieldTypes, exportDir: EXPORT_DIR });
    },
  },
  {
    name: "workflow",
    file: "workflow.json",
    preset: () =>
      definePreset({
        modules: [
          ...allModules.map((entry) => (entry.use === "@michaelthielemann/kestrel-bulk-default" ? { ...entry, config: presetBulkConfig({ features: workflowFeatures, collections: contentTypes, modules: [mediaModule, workflowModule] }) } : entry)),
          workflowModule,
        ],
        features: workflowFeatures,
        collections: contentTypes,
        fieldTypes,
        exportDir: EXPORT_DIR,
      }),
  },
  {
    name: "synthetic",
    file: "synthetic.json",
    preset: () => definePreset({ modules: syntheticModules, features: syntheticFeatures, collections: syntheticContentTypes, exportDir: EXPORT_DIR }),
  },
  {
    name: "queued-events",
    file: "queued-events.json",
    preset: () => definePreset({ modules: queuedModules, features: queuedFeatures, collections: contentTypes, fieldTypes, exportDir: EXPORT_DIR }),
  },
];

export function goldenOutput(preset: GoldenPreset): GoldenOutput {
  const pipelines = [...preset.pipelines].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    pipelines: Object.fromEntries(pipelines.map((pipeline) => [pipeline.name, [...pipeline.steps]])),
    triggers: [...preset.triggers],
  };
}

export function goldenText(preset: GoldenPreset): string {
  return `${JSON.stringify(goldenOutput(preset), null, 2)}\n`;
}
