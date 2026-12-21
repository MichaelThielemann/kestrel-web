import { loadNuxtConfig } from "@nuxt/kit";

/** The root directories of the Nuxt layers of the project at `root`, the project first; rejects with the reason when its Nuxt config cannot be loaded. */
export async function nuxtLayerRoots(root: string): Promise<string[]> {
  const options = await loadNuxtConfig({ cwd: root });
  const roots = options._layers.map((layer) => layer.cwd);
  return roots.length > 0 ? roots : [root];
}
