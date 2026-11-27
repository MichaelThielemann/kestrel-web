import { readdirSync } from "node:fs";
import { basename, join } from "node:path";

export const MIGRATIONS_DIR_DEFAULT = "migrations";

type Lister = (dir: string) => string[];

function errnoCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

export function listMigrationFiles(dir: string, list: Lister = readdirSync): string[] {
  let entries: string[];
  try {
    entries = list(dir);
  } catch (error) {
    const code = errnoCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
  return entries
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".d.ts") && !name.endsWith(".test.ts"))
    .sort()
    .map((name) => join(dir, name));
}

export function renderMigrationsModule(paths: string[]): string {
  const imports = paths.map((path, index) => `import _${index} from ${JSON.stringify(path)};`);
  const entries = paths.map((_, index) => `  _${index},`);
  return [...imports, "", "export const migrations = [", ...entries, "];", ""].join("\n");
}

/** The server-safe twin of `renderMigrationsModule`: only the file names, no imports. */
export function renderMigrationFilesModule(paths: string[]): string {
  return `export const migrationFiles = ${JSON.stringify(paths.map((path) => basename(path)))};\n`;
}
