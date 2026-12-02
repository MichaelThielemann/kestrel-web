import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineNuxtModule, useLogger } from "@nuxt/kit";
import { findShadowing, findingKey, shadowingMessage, type ImportEntry, type ImportRoots } from "./shadowing";

const LAYERS_DIR = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");

function withRealPath(path: string): string[] {
  try {
    const real = realpathSync(path);
    return real === path ? [path] : [path, real];
  } catch {
    return [path];
  }
}

function isInside(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

export default defineNuxtModule({
  meta: { name: "kestrel-import-shadowing" },
  setup(_options, nuxt) {
    const logger = useLogger("kestrel");
    const layersDirs = withRealPath(LAYERS_DIR);
    const layerRoots: string[] = [];
    const appRoots: string[] = [];
    for (const layer of nuxt.options._layers) {
      const cwd = withRealPath(layer.cwd);
      if (cwd.some((dir) => layersDirs.some((root) => isInside(dir, root)))) layerRoots.push(...cwd);
      else appRoots.push(...withRealPath(layer.config.srcDir));
    }
    const roots: ImportRoots = { layerRoots, appRoots };

    let presetImports: Promise<readonly ImportEntry[]> = Promise.resolve([]);
    nuxt.hook("imports:context", (context) => {
      presetImports = context.getImports().catch(() => []);
    });

    const warned = new Set<string>();
    nuxt.hook("modules:done", () => {
      nuxt.hook("imports:extend", async (imports) => {
        const all = [...(await presetImports), ...imports];
        for (const finding of findShadowing(all, roots)) {
          const key = findingKey(finding);
          if (warned.has(key)) continue;
          warned.add(key);
          logger.warn(shadowingMessage(finding, nuxt.options.rootDir));
        }
      });
    });
  },
});
