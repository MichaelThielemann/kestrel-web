import { consoleLogger, type BootInput, type KestrelConfigInput, type Logger } from "@michaelthielemann/kestrel";
import { withLayerBuckets } from "../../pipelines/ratelimit-buckets";
import { withTransferPipelines } from "../../pipelines/transfer";
import { listedModules } from "./modules";
import { isKnownTimeZone } from "../../time-zone";
import { applyBundledSchemas, type SchemaBundle } from "./bundled-schemas";
import { withLayerMigrations, type LayerMigrations } from "./layer-migrations";

export interface LayerBootInputSource {
  config: KestrelConfigInput;
  modules: BootInput["modules"];
  pipelines: BootInput["pipelines"];
  bundledSchemas: SchemaBundle;
  /** Check every step's `result` against its declared `output` after the step ran; a mismatch fails the request with `INTERNAL`. Default `false`. */
  validateOutput?: boolean;
  /** The content migrations of the layer and the mode they run in when the project has no migrations entry of its own. */
  layerMigrations?: LayerMigrations;
  /** Where the boot, the request handlers and a failed boot write to. Default `consoleLogger`. */
  logger?: Logger;
  /** The site time zone. The cron triggers are read in it unless the config names a zone itself. */
  timeZone?: string;
}

/** Whether the server checks step results against their declared output: under `nuxt dev` unless `KESTREL_VALIDATE_OUTPUT` is `"0"`, never in a production build. */
export function validateOutputSetting(dev: boolean, env: Record<string, string | undefined>): boolean {
  return dev && env.KESTREL_VALIDATE_OUTPUT !== "0";
}

const LOGGER_METHODS = ["step", "info", "warn", "error"] as const;

function checkedLogger(logger: Logger | undefined): Logger {
  if (logger === undefined) return consoleLogger;
  const candidate: unknown = logger;
  const record = typeof candidate === "object" && candidate !== null ? candidate : undefined;
  const missing = LOGGER_METHODS.filter((method) => {
    const value: unknown = record === undefined ? undefined : Reflect.get(record, method);
    return method === "warn" ? value !== undefined && typeof value !== "function" : typeof value !== "function";
  });
  if (missing.length > 0) throw new Error(`kestrel.logger.ts: the default export must be a Logger with the functions step, info and error (and warn, when present); ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing or not a function`);
  return logger;
}

function cronSettings(cron: KestrelConfigInput["cron"], siteZone: string | undefined): Pick<KestrelConfigInput, "cron"> {
  if (cron?.timezone !== undefined || siteZone === undefined || !isKnownTimeZone(siteZone)) return {};
  return { cron: { timezone: siteZone } };
}

/** The `BootInput` a layer project boots with: its config with every schema the build bundled in place of the file it names, the layer's default for every rate-limit bucket its pipelines check but the config leaves out, the layer's content migrations, the import, check and export pipelines a `transfer-default` entry derives from the final pipeline list with their event triggers, whether step results are validated against their declared output, the logger and the site time zone for the cron triggers. */
export function layerBootInput(source: LayerBootInputSource): Pick<BootInput, "config" | "modules" | "pipelines" | "validateOutput" | "logger"> {
  const triggers = source.config.triggers ?? [];
  const migrated = withLayerMigrations({ modules: source.config.modules, definitions: source.modules, pipelines: source.pipelines }, source.layerMigrations);
  const transfer = withTransferPipelines({ modules: migrated.modules, triggers, pipelines: migrated.pipelines }, listedModules(migrated.definitions, migrated.modules));
  return {
    config: { ...source.config, ...cronSettings(source.config.cron, source.timeZone), modules: withLayerBuckets(applyBundledSchemas(transfer.modules, source.bundledSchemas), transfer.pipelines), ...(transfer.triggers === triggers ? {} : { triggers: [...transfer.triggers] }) },
    modules: migrated.definitions,
    pipelines: transfer.pipelines,
    validateOutput: source.validateOutput === true,
    logger: checkedLogger(source.logger),
  };
}
