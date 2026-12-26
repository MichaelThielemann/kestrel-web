import { fileURLToPath } from "node:url";
import { loadOnDemand } from "./prefetch";

const app = fileURLToPath(new URL("./app", import.meta.url));

export default defineNuxtConfig({
  components: [{ path: `${app}/components`, prefix: "Kestrel", pathPrefix: true }],
  css: [`${app}/assets/css/site.css`],
  routeRules: { "/_preview/**": { ssr: false } },
  hooks: {
    "build:manifest": (manifest) => {
      for (const chunk of Object.values(manifest)) {
        if (chunk.src?.includes("node_modules/minisearch/")) Object.assign(chunk, { prefetch: false, preload: false });
      }
      loadOnDemand(manifest, (src) => src.endsWith("/public/app/utils/markup-limits.ts"));
    },
  },
});
