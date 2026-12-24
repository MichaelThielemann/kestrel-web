import { loadNuxtConfig } from "@nuxt/kit";
import { timeZoneSetting } from "../time-zone";

/** The root directories of the Nuxt layers of the project at `root`, the project first; rejects with the reason when its Nuxt config cannot be loaded. */
export async function nuxtLayerRoots(root: string): Promise<string[]> {
  const options = await loadNuxtConfig({ cwd: root });
  const roots = options._layers.map((layer) => layer.cwd);
  return roots.length > 0 ? roots : [root];
}

/** The site time zone the server of the project at `root` would run with: `NUXT_PUBLIC_KESTREL_TIME_ZONE`, else the Nuxt config's; rejects when the config cannot be loaded. */
export async function nuxtSiteTimeZone(root: string): Promise<string> {
  const variable = process.env.NUXT_PUBLIC_KESTREL_TIME_ZONE;
  if (variable !== undefined) return timeZoneSetting(variable);
  const options = await loadNuxtConfig({ cwd: root });
  return timeZoneSetting(options.runtimeConfig.public.kestrelTimeZone);
}
