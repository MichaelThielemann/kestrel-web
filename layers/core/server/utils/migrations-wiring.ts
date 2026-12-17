import { effectiveModuleConfig } from "@michaelthielemann/kestrel";

const MIGRATIONS_MODULE = "@michaelthielemann/kestrel-migrations-default";

/**
 * The boot error when `migrations/` holds files but the migrations module entry in the config lists none, so no
 * migration would ever run; `undefined` when the entry lists migrations, there are no files, or no entry exists.
 */
export function migrationsNotWired(
  modules: readonly { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }[],
  files: readonly string[],
): string | undefined {
  const entry = modules.find((candidate) => candidate.use === MIGRATIONS_MODULE);
  if (entry === undefined || files.length === 0) return undefined;
  const config = effectiveModuleConfig(entry);
  const listed: unknown = typeof config === "object" && config !== null ? Reflect.get(config, "migrations") : undefined;
  if (!Array.isArray(listed) || listed.length > 0) return undefined;
  return `migrations: the migrations directory holds ${files.length} file(s), but the ${MIGRATIONS_MODULE} entry in kestrel.config.ts lists no migration, so none of them runs; pass the #kestrel/migrations list to the migrations module (migrations: { migrations } in presetModuleConfig(), or config.migrations in a hand-written entry)`;
}
