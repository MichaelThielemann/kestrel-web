import { resolve } from "node:path";
import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { describe, expect, it } from "vitest";
import { presetModuleConfig } from "./config";
import type { ModuleEntry, PresetModuleConfigOptions } from "./config";
import { checkPreset } from "./index";
import type { Feature } from "./index";

const DATA_DIR = "/srv/kestrel/data";
const FILESYSTEM = "@michaelthielemann/kestrel-blobstore-filesystem";
const REPLICATION = "@michaelthielemann/kestrel-replication-sqlite";
const TRANSFER = "@michaelthielemann/kestrel-transfer-default";
const BACKUP = "@michaelthielemann/kestrel-backup-blobstore";

function options(extra: Partial<PresetModuleConfigOptions> = {}, features: Feature[] = ["replication", "transfer"]): PresetModuleConfigOptions {
  return {
    dataDir: DATA_DIR,
    blobstore: { use: FILESYSTEM, config: { root: resolve(DATA_DIR, "blobs") } },
    model: { types: { pages: { kind: "multi", fields: { title: { type: "text" } } } } },
    features,
    ...(features.includes("replication") ? { replication: { siteId: "test-site" } } : {}),
    roles: { roles: { admin: ["*"] }, anonymous: [] },
    bootstrap: { username: "admin", passwordHash: "scrypt$00$00" },
    ...extra,
  };
}

function prefixes(modules: readonly ModuleEntry[]): unknown {
  const entry = modules[0];
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry);
  return typeof config === "object" && config !== null && "privatePrefixes" in config ? config.privatePrefixes : undefined;
}

describe("the private prefixes of a filesystem blob store", () => {
  it("are those of the replica and the transfer files", () => {
    expect(prefixes(presetModuleConfig(options()))).toEqual(["replica/", "transfer/"]);
  });

  it("follow the prefixes the project configured", () => {
    const modules = presetModuleConfig(options({ overrides: { [REPLICATION]: { prefix: "database/" }, [TRANSFER]: { prefix: "exchange/" } } }));
    expect(prefixes(modules)).toEqual(["database/", "exchange/"]);
  });

  it("add to the ones the project named itself", () => {
    const blobstore = { use: FILESYSTEM, config: { root: "/blobs", privatePrefixes: ["backups/", "replica/"] } };
    expect(prefixes(presetModuleConfig(options({ blobstore })))).toEqual(["backups/", "replica/", "transfer/"]);
  });

  it("never name the public site or the media files", () => {
    expect(prefixes(presetModuleConfig(options({ overrides: { [REPLICATION]: { prefix: "site/replica/" }, [TRANSFER]: { prefix: "" } } })))).toBeUndefined();
    expect(prefixes(presetModuleConfig(options({ overrides: { [TRANSFER]: { prefix: "me" } } })))).toEqual(["replica/"]);
  });

  it("are not passed without a replica or transfer files, nor to another blob store", () => {
    const plain = presetModuleConfig(options({}, []));
    expect(plain[0]).toEqual({ use: FILESYSTEM, config: { root: resolve(DATA_DIR, "blobs") } });
    const s3 = { use: "@michaelthielemann/kestrel-blobstore-s3", config: { bucket: "b" } };
    expect(presetModuleConfig(options({ blobstore: s3 }))[0]).toEqual(s3);
  });

  it("are reported when a module added by hand keeps its copies outside them", () => {
    const backup = { use: BACKUP, config: { file: "data/kestrel.db", source: "data/snapshot.db", key: "backups/kestrel.db" } };
    const warned = (modules: readonly ModuleEntry[]): string[] => checkPreset({ modules: [...modules, backup], features: ["replication", "transfer"] }).warnings.filter((warning) => warning.code === "preset/private-prefix-readable").map((warning) => warning.message);
    const [message, ...rest] = warned(presetModuleConfig(options()));
    expect(rest).toEqual([]);
    expect(message).toContain("backups/kestrel.db");
    expect(message).toContain("privatePrefixes");
    expect(warned(presetModuleConfig(options({ blobstore: { use: FILESYSTEM, config: { root: "/blobs", privatePrefixes: ["backups/"] } } })))).toEqual([]);
  });
});
