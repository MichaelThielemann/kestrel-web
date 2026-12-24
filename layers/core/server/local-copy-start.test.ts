import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boot, defineConfig, type Logger } from "@michaelthielemann/kestrel";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { Feature } from "#kestrel/pipelines";
import { adminPasswordHash, envBlobstore, envReplication, kestrelDataDir } from "../config";
import { layerOpsFacts } from "../upgrade/ops";
import { layerBootInput } from "./utils/boot-input";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const FEATURES: readonly Feature[] = ["references", "replication"];
const SITE_ID_NAME = "KESTREL_REPLICA_SITE_ID";

let work: string;

beforeEach(() => {
  work = tempDir("kestrel-web-local-copy-");
  mkdirSync(join(work, "project", "shared"), { recursive: true });
  writeFileSync(join(work, "project", "shared", "model.ts"), `export const features = ${JSON.stringify(FEATURES)} as const;\n`);
  vi.stubEnv("KESTREL_APP_ROOT", work);
  vi.stubEnv("KESTREL_BLOCK_SCHEMA", fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url)));
  vi.stubEnv("NUXT_PUBLIC_SITE_URL", "https://example.org");
  vi.stubEnv(SITE_ID_NAME, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(work, { recursive: true, force: true });
});

interface StartedProject {
  warnings: readonly unknown[];
  logged: string[];
}

async function startProject(options: { localStart: boolean }): Promise<StartedProject> {
  const { contentModel, contentTypes } = await import("../../../playground/shared/model");
  const { default: collectionsUi } = await import("../../../playground/shared/collections-ui");
  const { default: fieldTypes } = await import("../../../playground/shared/field-types");
  const dataDir = kestrelDataDir();
  const modules = presetModuleConfig({
    dataDir,
    blobstore: envBlobstore(dataDir),
    model: contentModel,
    features: FEATURES,
    replication: envReplication(),
    collectionsUi,
    fieldTypes,
    roles: { roles: { admin: ["*"] }, anonymous: [] },
    bootstrap: { username: "admin", passwordHash: adminPasswordHash() },
  });
  const preset = definePreset({ modules, features: FEATURES, collections: contentTypes, collectionsUi, fieldTypes });
  const config = defineConfig({ modules, triggers: preset.triggers, http: null });
  const logged: string[] = [];
  const collect = (message: string): void => {
    logged.push(message);
  };
  const logger: Logger = { step: () => {}, info: () => {}, warn: collect, error: collect };
  const kestrel = await boot({ ...layerBootInput({ config: { ...config, http: null }, modules: presetModules(config.modules), pipelines: preset.pipelines, bundledSchemas: { mode: "none", schemas: {} } }), logger });
  try {
    await kestrel.start({ localStart: options.localStart });
    return { warnings: kestrel.warnings, logged };
  } finally {
    await kestrel.stop();
  }
}

describe("a local start of a copy of a project that replicates", () => {
  it("boots on the facts of the layer alone and leaves the replica of the deployed site as it was", async () => {
    const deployed = { blobs: join(work, "deployed-blobs"), database: join(work, "deployed.db") };
    vi.stubEnv("KESTREL_BLOBSTORE", "filesystem");
    vi.stubEnv("KESTREL_BLOBS_DIR", deployed.blobs);
    vi.stubEnv("KESTREL_DATABASE_FILE", deployed.database);
    vi.stubEnv(SITE_ID_NAME, "production");
    await startProject({ localStart: false });
    const listed = (): string[] => readdirSync(deployed.blobs, { recursive: true, encoding: "utf8" }).sort();
    const before = listed();

    const copy = { database: join(work, "copy.db"), blobs: join(work, "copy-blobs") };
    copyFileSync(deployed.database, copy.database);
    mkdirSync(copy.blobs);
    vi.stubEnv(SITE_ID_NAME, undefined);
    for (const [name, value] of Object.entries(layerOpsFacts(join(work, "project")).localBootEnv ?? {})) vi.stubEnv(name, value);
    vi.stubEnv("KESTREL_DATABASE_FILE", copy.database);
    vi.stubEnv("KESTREL_BLOBS_DIR", copy.blobs);
    const { warnings, logged } = await startProject({ localStart: true });

    expect(warnings).toEqual([]);
    expect(logged.filter((message) => message.includes("replication"))).toEqual([]);
    expect(JSON.parse(readFileSync(resolve(copy.blobs, "replica", "replica.json"), "utf8"))).toEqual({ siteId: envReplication().siteId });
    expect(listed()).toEqual(before);
  }, 30000);
});
