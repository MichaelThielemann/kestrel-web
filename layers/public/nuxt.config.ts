import { fileURLToPath } from "node:url";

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
    },
  },
});
