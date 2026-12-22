import { z } from "zod";
import { RENDERER, type Renderer } from "@michaelthielemann/kestrel-contracts/renderer2";
import { defineModule } from "@michaelthielemann/kestrel/defineModule";
import { DEFAULT_FETCH_TIMEOUT_MS, createRendererNuxt } from "./impl.ts";

export const configSchema = z
  .object({
    assets: z.boolean().default(true),
    failOnRenderProblems: z.boolean().default(false),
    fetchTimeoutMs: z.number().int().positive().default(DEFAULT_FETCH_TIMEOUT_MS),
  })
  .strict();

export default defineModule({
  name: "renderer/nuxt",
  provides: [RENDERER],
  requires: [],
  configSchema,

  setup(config): Promise<Renderer> {
    return Promise.resolve(createRendererNuxt(config));
  },
});
