#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SCOPE = /^@michaelthielemann\/kestrel(?:-[a-z0-9-]+)?$/;
const SECTIONS = ["dependencies", "devDependencies"];

function fail(message) {
  process.stderr.write(`kestrel-tarballs: ${message}\n`);
  process.exit(1);
}

/**
 * @typedef {{ name: string, file: string }} PackedPackage
 * @typedef {{ dependencies?: Record<string, string>, devDependencies?: Record<string, string>, peerDependencies?: Record<string, string> }} Manifest
 */

/**
 * Reads the package name from a tarball.
 * @param {string} file
 * @returns {PackedPackage}
 */
export function readTarball(file) {
  const result = spawnSync("tar", ["-xzOf", file, "package/package.json"], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`${file}: cannot read package/package.json (${result.stderr.trim()})`);
  const manifest = JSON.parse(result.stdout);
  if (typeof manifest.name !== "string") throw new Error(`${file}: the package has no name`);
  return { name: manifest.name, file };
}

/**
 * Adds every given package that no section lists to `devDependencies`, as a tarball dependency. A package that is
 * listed keeps its range: the override of `pnpm-workspace.yaml` replaces what it resolves to.
 * @param {Manifest} manifest
 * @param {PackedPackage[]} tarballs
 * @returns {Manifest}
 */
export function addMissingTarballDependencies(manifest, tarballs) {
  const next = structuredClone(manifest);
  for (const { name, file } of tarballs) {
    if (SECTIONS.some((section) => next[section]?.[name] !== undefined)) continue;
    next.devDependencies = { ...next.devDependencies, [name]: `file:${file}` };
  }
  return next;
}

/**
 * Adds the tarballs to the `overrides` block of a `pnpm-workspace.yaml` and excludes the kestrel scope from the trust policy.
 * @param {string} source
 * @param {PackedPackage[]} tarballs
 * @returns {string}
 */
export function pointWorkspaceAtTarballs(source, tarballs) {
  if (!/^overrides:\n/m.test(source)) throw new Error("pnpm-workspace.yaml has no overrides: block");
  if (/^trustPolicyExclude:/m.test(source)) throw new Error("pnpm-workspace.yaml already has trustPolicyExclude");
  const lines = tarballs.map(({ name, file }) => {
    if (/['\n]/.test(name + file)) throw new Error(`${file}: the path or name contains a quote or a newline`);
    return `  '${name}': 'file:${file}'\n`;
  });
  const withOverrides = source.replace(/^overrides:\n/m, `overrides:\n${lines.join("")}`);
  return `${withOverrides.endsWith("\n") ? withOverrides : `${withOverrides}\n`}trustPolicyExclude:\n  - '@michaelthielemann/*'\n`;
}

/**
 * Lists the kestrel packages among the tarballs of a directory, one per package.
 * @param {string} directory
 * @returns {PackedPackage[]}
 */
export function packedKestrelPackages(directory) {
  const files = readdirSync(directory).filter((entry) => entry.endsWith(".tgz")).sort();
  const packed = files.map((entry) => readTarball(resolve(directory, entry))).filter(({ name }) => SCOPE.test(name));
  if (packed.length === 0) throw new Error(`${directory}: no kestrel package tarball`);
  const names = new Set();
  for (const { name, file } of packed) {
    if (names.has(name)) throw new Error(`${file}: a second tarball for ${name}`);
    names.add(name);
  }
  return packed;
}

function main(argv) {
  const [directory, ...rest] = argv;
  if (directory === undefined) fail("usage: kestrel-tarballs.mjs <tarball-directory> [--root <workspace>]");
  const rootIndex = rest.indexOf("--root");
  const root = resolve(rootIndex === -1 ? process.cwd() : (rest[rootIndex + 1] ?? fail("--root needs a directory")));
  const tarballs = packedKestrelPackages(resolve(directory));
  const manifestPath = join(root, "package.json");
  const workspacePath = join(root, "pnpm-workspace.yaml");
  writeFileSync(manifestPath, `${JSON.stringify(addMissingTarballDependencies(JSON.parse(readFileSync(manifestPath, "utf8")), tarballs), null, 2)}\n`);
  writeFileSync(workspacePath, pointWorkspaceAtTarballs(readFileSync(workspacePath, "utf8"), tarballs));
  process.stdout.write(`kestrel-tarballs: ${tarballs.length} packages point at ${resolve(directory)}\n`);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
