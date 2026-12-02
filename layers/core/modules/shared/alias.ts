import type { Nuxt } from "@nuxt/schema";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";

type ViteAliasEntry = { find: string | RegExp; replacement: string };
type ViteAliasConfig = { resolve?: { alias?: Record<string, string> | readonly ViteAliasEntry[] } };

/** The bundlers an alias is registered with; a target left out is not registered. */
export interface AliasTargets {
  nuxt?: boolean;
  vite?: boolean;
  nitro?: boolean;
}

/** Adds `id` to a Vite config: an existing entry of the same id wins in an object, in an array the new entry comes first. */
export function addViteAlias(config: ViteAliasConfig, id: string, dst: string): void {
  config.resolve ??= {};
  const existing = config.resolve.alias ?? {};
  config.resolve.alias = Array.isArray(existing)
    ? [{ find: id, replacement: dst }, ...boundaryCast<readonly ViteAliasEntry[]>(existing, "host")]
    : { [id]: dst, ...existing };
}

/**
 * Registers the virtual module `id` at `dst` with Nuxt's own alias map, the Vite build and the Nitro build, or with
 * the subset named in `targets` (all three by default). An alias that is already present in the Vite or Nitro
 * config keeps its target.
 */
export function registerKestrelAlias(nuxt: Nuxt, id: string, dst: string, targets: AliasTargets = {}): void {
  const { nuxt: inNuxt = true, vite = true, nitro = true } = targets;
  if (inNuxt) nuxt.options.alias[id] = dst;
  if (vite) nuxt.hook("vite:extendConfig", (config) => addViteAlias(config, id, dst));
  if (nitro) {
    nuxt.hook("nitro:config", (config) => {
      config.alias = { [id]: dst, ...(config.alias ?? {}) };
    });
  }
}
