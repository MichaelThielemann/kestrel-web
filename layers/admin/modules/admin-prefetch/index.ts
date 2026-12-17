import { basename, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { addVitePlugin, defineNuxtModule } from "@nuxt/kit";
import type { NuxtPage } from "@nuxt/schema";
import { adminRoots, disableAdminOnlyPrefetch } from "./reachability";

const ADMIN_APP_DIR = fileURLToPath(new URL("../../app", import.meta.url)) + sep;

const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");

function pageFiles(pages: NuxtPage[]): string[] {
  return pages.flatMap((page) => [...(page.file ? [page.file] : []), ...pageFiles(page.children ?? [])]);
}

export default defineNuxtModule({
  meta: { name: "kestrel-admin-prefetch" },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return;
    const adminFiles = new Set<string>();
    addVitePlugin(
      {
        name: "kestrel-admin-chunks",
        generateBundle(_output, bundle) {
          for (const output of Object.values(bundle)) {
            if (output.type === "chunk" && output.moduleIds.some((id) => id.startsWith(ADMIN_APP_DIR))) adminFiles.add(basename(output.fileName));
          }
        },
      },
      { server: false },
    );
    nuxt.hook("build:manifest", (manifest) => {
      const pages = nuxt.apps.default?.pages ?? [];
      const key = (file: string) => relative(nuxt.options.srcDir, file);
      const adminPages = pageFiles(pages.filter((page) => isAdminPath(page.path))).map(key);
      const publicPages = pageFiles(pages.filter((page) => !isAdminPath(page.path))).map(key);
      disableAdminOnlyPrefetch(manifest, publicPages, adminRoots(manifest, adminPages, adminFiles));
    });
  },
});
