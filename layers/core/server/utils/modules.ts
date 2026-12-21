import { effectiveModuleConfig } from "@michaelthielemann/kestrel";

export interface ConfigEntry {
  use: string;
  config?: unknown;
  defaults?: { from: string; values: Record<string, unknown> };
}

export interface ModuleLike {
  name: string;
  configSchema?: { safeParse: (value: unknown) => { success: boolean; data?: unknown } };
}

export interface StepOwnerLookup {
  steps: { owner: (step: string) => string | undefined };
}

export type ModulesByUse = Readonly<Record<string, ModuleLike>>;

function loadedModule(modules: ModulesByUse, use: string): ModuleLike | undefined {
  return Object.hasOwn(modules, use) ? modules[use] : undefined;
}

/** The loaded modules `entries` name, in the order of the entries. */
export function listedModules<M extends ModuleLike>(modules: Readonly<Record<string, M>>, entries: readonly ConfigEntry[]): M[] {
  return entries.flatMap((entry) => {
    const mod = Object.hasOwn(modules, entry.use) ? modules[entry.use] : undefined;
    return mod === undefined ? [] : [mod];
  });
}

export function moduleNameForStep(modules: ModulesByUse, owner: string | undefined): string | undefined {
  if (owner === undefined) return undefined;
  return Object.values(modules).find((mod) => mod.name === owner)?.name;
}

export function hasModuleForStep(modules: ModulesByUse, owner: string | undefined): boolean {
  return moduleNameForStep(modules, owner) !== undefined;
}

/** The parsed config of the entry whose module owns the step; the raw config where the module declares no schema or the value does not parse; `undefined` where no entry names such a module. */
export function moduleConfigForStep(modules: ModulesByUse, entries: readonly ConfigEntry[], owner: string | undefined): unknown {
  if (owner === undefined) return undefined;
  const entry = entries.find((candidate) => loadedModule(modules, candidate.use)?.name === owner);
  if (entry === undefined) return undefined;
  const raw = effectiveModuleConfig(entry) ?? {};
  const parsed = loadedModule(modules, entry.use)?.configSchema?.safeParse(raw);
  return parsed?.success === true ? parsed.data : raw;
}
