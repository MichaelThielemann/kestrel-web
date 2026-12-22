import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { SerializedBlock } from "../../app/types/kestrel";
import { listMigrationFiles } from "../migrations/scan";
import { BLOCK_LOCK_FILE, BLOCK_LOCK_RELEASE_VARIABLE, evaluateBlockLock } from "./lock";

export interface ApplyLockInput {
  rootDir: string;
  migrationsDir: string;
  /** Read only when the project has a lock file or asks for one, since it scans every block. */
  definitions: () => readonly SerializedBlock[];
  /** `build` aborts on a violation, `prepare` and `dev` only warn; the release works in `build` and `prepare`. */
  mode: "build" | "prepare" | "dev";
  env: Readonly<Record<string, string | undefined>>;
  log: (line: string) => void;
}

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * Compares the block schema with the project's lock file, when it has one: a violation aborts `nuxt build` with an
 * error and is a warning in `nuxt prepare` and in the dev server; `KESTREL_BLOCKS_LOCK=release` rewrites (or creates)
 * the lock file in `nuxt build` and `nuxt prepare` and logs the diff.
 */
export function applyBlockLock(input: ApplyLockInput): void {
  const path = join(input.rootDir, BLOCK_LOCK_FILE);
  const lockText = readIfPresent(path);
  const release = input.mode !== "dev" && input.env[BLOCK_LOCK_RELEASE_VARIABLE] === "release";
  if (lockText === undefined && !release) return;
  const outcome = evaluateBlockLock({
    lockText,
    definitions: input.definitions(),
    migrationFiles: listMigrationFiles(input.migrationsDir).map((file) => basename(file)),
    release,
  });
  switch (outcome.status) {
    case "absent":
    case "unchanged":
      return;
    case "released":
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, outcome.text);
      input.log([`${outcome.created ? "Created" : "Rewrote"} ${BLOCK_LOCK_FILE}:`, ...outcome.diff.map((line) => `  ${line}`)].join("\n"));
      return;
    case "migrated":
      input.log(`${BLOCK_LOCK_FILE} is behind the blocks, but ${outcome.migrations.join(", ")} in migrations/ is newer than the lock; run ${BLOCK_LOCK_RELEASE_VARIABLE}=release nuxt prepare once the migration is applied to record the current blocks.`);
      return;
    case "violated":
      if (input.mode === "build") throw new Error(outcome.message);
      input.log(outcome.message);
  }
}

/** The message of a block schema that left the project's lock file and that no newer migration file lifts, `undefined` otherwise; reads only, whatever the release variable says. */
export function blockLockViolation(input: Pick<ApplyLockInput, "rootDir" | "migrationsDir" | "definitions">): string | undefined {
  const lockText = readIfPresent(join(input.rootDir, BLOCK_LOCK_FILE));
  if (lockText === undefined) return undefined;
  const outcome = evaluateBlockLock({ lockText, definitions: input.definitions(), migrationFiles: listMigrationFiles(input.migrationsDir).map((file) => basename(file)), release: false });
  return outcome.status === "violated" ? outcome.message : undefined;
}
