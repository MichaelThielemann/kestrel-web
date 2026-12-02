import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { packedKestrelPackages, addMissingTarballDependencies, pointWorkspaceAtTarballs } from "./kestrel-tarballs.mjs";

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "kestrel-tarballs.mjs");

let work: string;

function pack(directory: string, fileName: string, manifest: Record<string, unknown>) {
  const staging = mkdtempSync(join(work, "staging-"));
  mkdirSync(join(staging, "package"));
  writeFileSync(join(staging, "package", "package.json"), JSON.stringify(manifest));
  execFileSync("tar", ["-czf", join(directory, fileName), "-C", staging, "package"]);
}

function readManifest(path: string): Manifest {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null) throw new Error(`${path} is not an object`);
  return value;
}

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "kestrel-tarballs-"));
});

afterEach(() => {
  rmSync(work, { recursive: true, force: true });
});

const WORKSPACE = "packages:\n  - packages/*\nminimumReleaseAgeExclude:\n  - '@michaelthielemann/*'\noverrides:\n  'glob@13': ^14.0.2\n";

describe("packedKestrelPackages", () => {
  it("names every kestrel tarball by the package inside and skips other tarballs", () => {
    const tarballs = join(work, "tarballs");
    mkdirSync(tarballs);
    pack(tarballs, "a.tgz", { name: "@michaelthielemann/kestrel", version: "6.0.1" });
    pack(tarballs, "b.tgz", { name: "@michaelthielemann/kestrel-contracts", version: "6.0.1" });
    pack(tarballs, "c.tgz", { name: "left-pad", version: "1.0.0" });
    expect(packedKestrelPackages(tarballs).map(({ name }) => name)).toEqual(["@michaelthielemann/kestrel", "@michaelthielemann/kestrel-contracts"]);
  });

  it("refuses a directory without a kestrel tarball and two tarballs of one package", () => {
    const tarballs = join(work, "tarballs");
    mkdirSync(tarballs);
    expect(() => packedKestrelPackages(tarballs)).toThrow(/no kestrel package tarball/);
    pack(tarballs, "a.tgz", { name: "@michaelthielemann/kestrel", version: "6.0.1" });
    pack(tarballs, "b.tgz", { name: "@michaelthielemann/kestrel", version: "6.0.2" });
    expect(() => packedKestrelPackages(tarballs)).toThrow(/second tarball for @michaelthielemann\/kestrel/);
  });
});

describe("addMissingTarballDependencies", () => {
  const tarballs = [
    { name: "@michaelthielemann/kestrel", file: "/t/kestrel.tgz" },
    { name: "@michaelthielemann/kestrel-openapi", file: "/t/openapi.tgz" },
    { name: "@michaelthielemann/kestrel-contracts", file: "/t/contracts.tgz" },
  ];

  it("keeps the range of a package the manifest lists and adds one that is only a peer as a direct dependency", () => {
    const manifest: Manifest = {
      dependencies: { "@michaelthielemann/kestrel": "^6.0.0", vue: "^3" },
      devDependencies: { "@michaelthielemann/kestrel-openapi": "^6.0.0" },
      peerDependencies: { "@michaelthielemann/kestrel-contracts": "^6.0.0" },
    };
    const next = addMissingTarballDependencies(manifest, tarballs);
    expect(next.dependencies).toEqual(manifest.dependencies);
    expect(next.devDependencies).toEqual({ "@michaelthielemann/kestrel-openapi": "^6.0.0", "@michaelthielemann/kestrel-contracts": "file:/t/contracts.tgz" });
    expect(next.peerDependencies).toEqual(manifest.peerDependencies);
    expect(manifest.dependencies?.["@michaelthielemann/kestrel"]).toBe("^6.0.0");
  });
});

describe("pointWorkspaceAtTarballs", () => {
  const tarballs = [{ name: "@michaelthielemann/kestrel", file: "/t/kestrel.tgz" }];

  it("adds the tarballs to the existing overrides and excludes the scope from the trust policy", () => {
    const next = pointWorkspaceAtTarballs(WORKSPACE, tarballs);
    expect(next).toContain("overrides:\n  '@michaelthielemann/kestrel': 'file:/t/kestrel.tgz'\n  'glob@13': ^14.0.2\n");
    expect(next.match(/^overrides:/gm)).toHaveLength(1);
    expect(next).toMatch(/\ntrustPolicyExclude:\n {2}- '@michaelthielemann\/\*'\n$/);
    expect(next).toContain("minimumReleaseAgeExclude:\n  - '@michaelthielemann/*'\n");
  });

  it("refuses a workspace file without an overrides block, with a trust policy exclusion already, or a path with a quote", () => {
    expect(() => pointWorkspaceAtTarballs("packages:\n  - a\n", tarballs)).toThrow(/no overrides/);
    expect(() => pointWorkspaceAtTarballs(`${WORKSPACE}trustPolicyExclude:\n  - x\n`, tarballs)).toThrow(/already has trustPolicyExclude/);
    expect(() => pointWorkspaceAtTarballs(WORKSPACE, [{ name: "@michaelthielemann/kestrel", file: "/t/it's.tgz" }])).toThrow(/quote/);
  });
});

describe("the command", () => {
  it("adds the missing dependencies to package.json and the overrides to pnpm-workspace.yaml of the given root, once", () => {
    const tarballs = join(work, "tarballs");
    const root = join(work, "root");
    mkdirSync(tarballs);
    mkdirSync(root);
    pack(tarballs, "k.tgz", { name: "@michaelthielemann/kestrel", version: "6.0.1" });
    pack(tarballs, "c.tgz", { name: "@michaelthielemann/kestrel-contracts", version: "6.0.1" });
    writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { "@michaelthielemann/kestrel": "^6.0.0" } }));
    writeFileSync(join(root, "pnpm-workspace.yaml"), WORKSPACE);
    const result = spawnSync(process.execPath, [SCRIPT, tarballs, "--root", root], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    const manifest = readManifest(join(root, "package.json"));
    expect(manifest.dependencies).toEqual({ "@michaelthielemann/kestrel": "^6.0.0" });
    expect(manifest.devDependencies).toEqual({ "@michaelthielemann/kestrel-contracts": `file:${join(tarballs, "c.tgz")}` });
    const workspace = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain(`'@michaelthielemann/kestrel': 'file:${join(tarballs, "k.tgz")}'`);
    expect(workspace).toContain(`'@michaelthielemann/kestrel-contracts': 'file:${join(tarballs, "c.tgz")}'`);
    expect(spawnSync(process.execPath, [SCRIPT, tarballs, "--root", root], { encoding: "utf8" }).status).toBe(1);
  });

  it("exits with status 1 and a message when the directory holds no kestrel tarball", () => {
    const tarballs = join(work, "empty");
    mkdirSync(tarballs);
    const result = spawnSync(process.execPath, [SCRIPT, tarballs, "--root", work], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no kestrel package tarball/);
  });
});
