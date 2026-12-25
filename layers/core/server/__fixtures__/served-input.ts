import type { BootInput } from "@michaelthielemann/kestrel";
import { layerBootInput } from "../utils/boot-input";

/** The boot input the server makes of `input`: with the pipelines and triggers the layer derives from its modules and pipelines, and without bundled schemas. */
export function servedInput({ config, modules, pipelines, ...rest }: BootInput): BootInput {
  return { ...layerBootInput({ config, modules, pipelines, bundledSchemas: { mode: "none", schemas: {} } }), ...rest };
}
