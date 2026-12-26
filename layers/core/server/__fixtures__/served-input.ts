import type { BootInput } from "@michaelthielemann/kestrel";
import { layerBootInput, type LayerBootInputSource } from "../utils/boot-input";

/** The boot input the server makes of `input`: with the pipelines and triggers the layer derives from its modules and pipelines, and without bundled schemas; `declaredBounds` are those of the fields whose schema is a file. */
export function servedInput({ config, modules, pipelines, ...rest }: BootInput, declaredBounds: LayerBootInputSource["declaredBounds"] = {}): BootInput {
  return { ...layerBootInput({ config, modules, pipelines, bundledSchemas: { mode: "none", schemas: {} }, declaredBounds }), ...rest };
}
