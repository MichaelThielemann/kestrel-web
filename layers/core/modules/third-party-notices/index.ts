import { fileURLToPath } from "node:url";
import { defineNuxtModule } from "@nuxt/kit";
import { writeNotices } from "./notices";

const NOTICE_SOURCES = [fileURLToPath(new URL("../../../admin/app/utils/icons.ts", import.meta.url))];

export default defineNuxtModule({
  meta: { name: "kestrel-third-party-notices" },
  setup(_options, nuxt) {
    nuxt.hook("nitro:build:public-assets", async (nitro) => {
      await writeNotices(nitro.options.output.publicDir, NOTICE_SOURCES);
    });
  },
});
