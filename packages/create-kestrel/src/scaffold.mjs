import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { hashPassword } from "./password.mjs";
import { envFile, renderTemplate, templateValues } from "./render.mjs";

const ENV_FILE = ".env";
const OWNER_ONLY = 0o600;
const FEATURE_FILES = { "app/blocks/Search.vue": "delivery", "app/components/SiteButton.vue": "delivery", "app/components/SiteField.vue": "delivery" };

export function readVersions(packageRoot) {
  const parsed = JSON.parse(readFileSync(join(packageRoot, "versions.json"), "utf8"));
  return parsed;
}

export function targetName(relativePath) {
  const segments = relativePath.split("/");
  const last = segments[segments.length - 1];
  segments[segments.length - 1] = last.startsWith("_") ? `.${last.slice(1)}` : last;
  return segments.join("/");
}

export function templateEntries(templateDir) {
  const entries = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else entries.push(relative(templateDir, full).split(/[\\/]/).join("/"));
    }
  };
  walk(templateDir);
  return entries;
}

export function projectFiles(answers, versions, templateDir) {
  const values = templateValues(answers, versions);
  const files = new Map();
  for (const entry of templateEntries(templateDir)) {
    if (entry in FEATURE_FILES && !answers.features.includes(FEATURE_FILES[entry])) continue;
    files.set(targetName(entry), renderTemplate(readFileSync(join(templateDir, entry), "utf8"), values));
  }
  files.set(ENV_FILE, envFile(answers, hashPassword(answers.password), randomBytes(32).toString("hex"), randomBytes(32).toString("hex")));
  return files;
}

export function occupants(directory) {
  try {
    return readdirSync(directory).filter((entry) => entry !== ".git" && entry !== ".DS_Store");
  } catch {
    return [];
  }
}

function errorCode(error) {
  return error instanceof Error && "code" in error ? String(error.code) : String(error);
}

export function occupiedProblem(directory, cwd, { force = false, remedy = "pass --force to scaffold into it anyway" } = {}) {
  const name = relative(cwd, directory) || "the current directory";
  let entries;
  try {
    if (!statSync(directory).isDirectory()) return `${name} is a file, not a directory`;
    entries = readdirSync(directory);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT") return null;
    if (code === "ENOTDIR") return `${name} cannot be created: a part of its path is a file`;
    return `${name} cannot be read (${code})`;
  }
  const taken = entries.filter((entry) => entry !== ".git" && entry !== ".DS_Store");
  if (taken.length === 0 || force) return null;
  return `${name} is not empty (${taken.slice(0, 3).join(", ")}) — ${remedy}`;
}

export function writeProject(directory, files) {
  for (const [path, content] of files) {
    const full = join(directory, path);
    mkdirSync(dirname(full), { recursive: true });
    if (path === ENV_FILE) {
      rmSync(full, { force: true });
      writeFileSync(full, content, { mode: OWNER_ONLY, flag: "wx" });
    } else {
      writeFileSync(full, content);
    }
  }
}
