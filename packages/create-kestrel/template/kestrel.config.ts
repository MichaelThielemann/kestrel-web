import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";
import { __CONFIG_IMPORTS__ } from "#kestrel/config";
import { __MIGRATIONS_IMPORT__ } from "#kestrel/migrations";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { PresetPipelineChanges } from "#kestrel/pipelines";
import { contentModel, contentTypes, features, homeSlug, prefixPrimary } from "./shared/model";
import collectionsUi from "./shared/collections-ui";

const dataDir = kestrelDataDir();

const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {};

const modules = presetModuleConfig({
  dataDir,
  blobstore: envBlobstore(dataDir),
  model: contentModel,
  features,
  collectionsUi,
  homeSlug,
  prefixPrimary,
  robots: envRobots(),
  replication: __ENV_REPLICATION__,
  search: __SEARCH__,
  roles: {
    roles: { admin: ["*"], editor: [__PAGES_EDITOR_GRANTS__, "media.*", "images.read", "settings.read", "redirects.*"] },
    anonymous: ["pages.read", "settings.read", "media.read"],
  },
  bootstrap: { username: __ADMIN_USER__, passwordHash: adminPasswordHash() },
  pipelines: pipelineChanges,
  migrations: __MIGRATIONS__,
  audit: __AUDIT__,
});

export const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, ...pipelineChanges });

export default defineConfig({ modules, triggers: preset.triggers, http: null });
