import type { BootInput, KestrelConfigInput } from "@michaelthielemann/kestrel";
import { withLayerBuckets } from "../../pipelines/ratelimit-buckets";
import { withTransferPipelines } from "../../pipelines/transfer";
import { listedModules } from "./modules";
import { applyBundledSchemas, type SchemaBundle } from "./bundled-schemas";

export interface LayerBootInputSource {
  config: KestrelConfigInput;
  modules: BootInput["modules"];
  pipelines: BootInput["pipelines"];
  bundledSchemas: SchemaBundle;
  /** Check every step's `result` against its declared `output` after the step ran; a mismatch fails the request with `INTERNAL`. Default `false`. */
  validateOutput?: boolean;
}

/** Whether the server checks step results against their declared output: under `nuxt dev` unless `KESTREL_VALIDATE_OUTPUT` is `"0"`, never in a production build. */
export function validateOutputSetting(dev: boolean, env: Record<string, string | undefined>): boolean {
  return dev && env.KESTREL_VALIDATE_OUTPUT !== "0";
}

/** The `BootInput` a layer project boots with: its config with every schema the build bundled in place of the file it names, the layer's default for every rate-limit bucket its pipelines check but the config leaves out, the import, check and export pipelines a `transfer-default` entry derives from the final pipeline list with their event triggers, and whether step results are validated against their declared output. */
export function layerBootInput(source: LayerBootInputSource): Pick<BootInput, "config" | "modules" | "pipelines" | "validateOutput"> {
  const triggers = source.config.triggers ?? [];
  const transfer = withTransferPipelines({ modules: source.config.modules, triggers, pipelines: source.pipelines }, listedModules(source.modules, source.config.modules));
  return {
    config: { ...source.config, modules: withLayerBuckets(applyBundledSchemas(transfer.modules, source.bundledSchemas), transfer.pipelines), ...(transfer.triggers === triggers ? {} : { triggers: [...transfer.triggers] }) },
    modules: source.modules,
    pipelines: transfer.pipelines,
    validateOutput: source.validateOutput === true,
  };
}
