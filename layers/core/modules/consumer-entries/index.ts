import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineNuxtModule, useLogger } from "@nuxt/kit";
import { registerKestrelAlias } from "../shared/alias";
import { CONSUMER_ENTRIES } from "../../upgrade/aliases";
import { orphanedEntryWarning } from "./orphans";

const TYPES = fileURLToPath(new URL("../../types/consumer-entries.d.ts", import.meta.url));

export default defineNuxtModule({
  meta: { name: "kestrel-consumer-entries" },
  setup(_options, nuxt) {
    const orphans = orphanedEntryWarning(nuxt.options.rootDir);
    if (orphans !== undefined) useLogger("kestrel").warn(orphans);

    for (const { id, entry, fallback } of CONSUMER_ENTRIES) {
      const consumerEntry = resolve(nuxt.options.rootDir, entry);
      const target = existsSync(consumerEntry) ? consumerEntry : fallback;
      registerKestrelAlias(nuxt, id, target);
    }

    nuxt.hook("prepare:types", ({ references }) => {
      references.push({ path: TYPES });
    });
  },
});
