import { consoleLogger, type Kestrel } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { setNuxtRenderer } from "@michaelthielemann/kestrel-renderer-nuxt";
import buildAssets from "#kestrel/build-assets";
import bundledSchemas from "#kestrel/schemas";
import { pipelines } from "#kestrel/consumer-pipelines";
import { imageSizes } from "#kestrel/image-sizes";
import modules from "#kestrel/consumer-modules";
import { migrationFiles } from "#kestrel/migration-files";
import config from "~~/kestrel.config";
import fieldTypes from "#kestrel/field-types";
import collectionsUi from "~~/shared/collections-ui";
import { contentTypes, homeSlug, locales, prefixPrimary } from "~~/shared/model";
import { collectionLayoutProblems } from "../../collections-ui";
import { collectionZoneFieldProblems } from "../../field-types";
import { siteModelProblem } from "../utils/site-model";
import { inlineTypesFor } from "../utils/inline-types";
import { bodyLimits } from "../utils/body-limits";
import { uploadLimits } from "../utils/limits";
import { layerBootInput, validateOutputSetting } from "../utils/boot-input";
import { assertMediaPaths } from "../utils/media-paths";
import { kestrelHandlers, type KestrelHandlers } from "../utils/kestrel-handlers";
import { projectStatusFilter } from "../utils/status-filter";
import { projectLinkCheckFailure } from "../utils/link-checks";
import { dateRangeSchemaFailure } from "../utils/date-range-checks";
import { bootWithAdminBootstrapCheck } from "../utils/admin-bootstrap";
import { withFieldGrantHint } from "../utils/field-grant-hint";
import { withPipelineEntryHint } from "../utils/pipeline-entry-hint";
import { reportBootFailure, stopAfterFailedBoot, type KestrelState, type KestrelStatus } from "../utils/boot-failure";
import { rendererTarget } from "../utils/renderer-target";
import { checkDeliveryBuild, siteUrlMismatch } from "../utils/build-check";
import { migrationsNotWired } from "../utils/migrations-wiring";
import { warnAboutStoredBodies } from "../utils/stored-bodies";
import type { ProbeDetailsAccess } from "../utils/probe-details";
import { accessLists, probeDetailsSetting } from "./access";

const IMAGES_REGISTER_PIPELINE = "registerImageSizesBoot";
const CONTENT_LIST_STEP = "content.list";

export type { KestrelState, KestrelStatus };

function assertStatusFilters(kestrel: Kestrel): void {
  const httpPipelines = kestrel.describe().triggers.http.map((trigger) => trigger.pipeline);
  const { failure, warning } = projectStatusFilter(modules, config.modules, kestrel.steps.owner(CONTENT_LIST_STEP), collectionsUi, pipelines, httpPipelines);
  if (failure !== undefined) throw new Error(failure);
  if (warning !== undefined) consoleLogger.warn?.(warning);
  const links = projectLinkCheckFailure(modules, config.modules, kestrel.steps.owner(CONTENT_LIST_STEP), collectionsUi, pipelines);
  if (links !== undefined) throw new Error(links);
  const dateRanges = dateRangeSchemaFailure(config.modules, () => contentTypes, fieldTypes, collectionsUi);
  if (dateRanges !== undefined) throw new Error(dateRanges);
}

async function registerImageSizes(kestrel: Kestrel): Promise<void> {
  if (imageSizes.length === 0) return;
  if (!pipelines.some((pipeline) => pipeline.name === IMAGES_REGISTER_PIPELINE)) return;
  const run = await kestrel.run(IMAGES_REGISTER_PIPELINE, { trigger: { kind: "event", name: "boot" }, payload: { sizes: imageSizes } });
  if (run.status >= 400) consoleLogger.error("images: the declared sizes could not be registered", { status: run.status, reason: run.error ?? "" });
}

let instance: Promise<Kestrel> | undefined;
let runningBuild: string | undefined;
let runningSiteUrl: string | undefined;
let state: KestrelState = "booting";
let bootError: string | undefined;

export function getKestrelState(): KestrelStatus {
  return bootError === undefined ? { state } : { state, error: bootError };
}

function recordBootFailure(err: unknown): void {
  state = "failed";
  bootError = reportBootFailure(err, { logger: consoleLogger, dev: import.meta.dev, exit: (code) => process.exit(code) });
}

/** What `/api/health` and `/api/ready` decide the details of their answers by. */
export function probeDetailsAccess(): ProbeDetailsAccess {
  const lists = accessLists();
  return {
    details: probeDetailsSetting(),
    admin: lists.admin,
    resolve: lists.resolve,
    kestrel: () => (state === "ready" ? getKestrel() : Promise.resolve(undefined)),
  };
}

export function getKestrel(): Promise<Kestrel> {
  instance ??= (async () => {
    let kestrel: Kestrel | undefined;
    try {
      const siteProblem = siteModelProblem(config.modules, { prefixPrimary, homeSlug });
      if (siteProblem !== undefined) throw new Error(siteProblem);
      const unwired = migrationsNotWired(config.modules, migrationFiles);
      if (unwired !== undefined) throw new Error(unwired);
      const layoutProblems = collectionLayoutProblems(contentTypes, collectionsUi);
      if (layoutProblems.length > 0) throw new Error(layoutProblems.join("\n"));
      const zoneProblems = collectionZoneFieldProblems(contentTypes, fieldTypes, collectionsUi);
      if (zoneProblems.length > 0) throw new Error(zoneProblems.map((problem) => `${problem.code}: ${problem.message}`).join("\n"));
      kestrel = await bootWithAdminBootstrapCheck({ ...layerBootInput({ config, modules, pipelines, bundledSchemas, validateOutput: validateOutputSetting(import.meta.dev, process.env) }), logger: consoleLogger });
      assertStatusFilters(kestrel);
      assertMediaPaths(kestrel, modules, config.modules);
      await kestrel.start();
      await registerImageSizes(kestrel);
      const mismatch = siteUrlMismatch(config.modules, runningSiteUrl);
      if (mismatch !== undefined) consoleLogger.warn?.(mismatch);
      await checkDeliveryBuild(kestrel, { build: runningBuild, siteUrl: runningSiteUrl, dev: import.meta.dev, pipelines, logger: consoleLogger });
      void warnAboutStoredBodies(kestrel, { types: contentTypes, locales, logger: consoleLogger });
      state = "ready";
      return kestrel;
    } catch (err) {
      const hinted = withPipelineEntryHint(withFieldGrantHint(err));
      if (kestrel !== undefined) await stopAfterFailedBoot(kestrel, consoleLogger);
      recordBootFailure(hinted);
      throw hinted;
    }
  })();
  return instance;
}

const NITRO_DEFAULT_SHUTDOWN_TIMEOUT_MS = 30000;

function stopOptions(): { timeoutMs: number } | undefined {
  if (config.shutdownTimeoutMs !== undefined) return undefined;
  const parsed = Number.parseInt(process.env.NITRO_SHUTDOWN_TIMEOUT || "", 10);
  const nitroWindow = parsed > 0 ? parsed : NITRO_DEFAULT_SHUTDOWN_TIMEOUT_MS;
  return { timeoutMs: Math.floor(nitroWindow / 2) };
}

export default defineNitroPlugin((nitro) => {
  const runtime = useRuntimeConfig();
  const app = runtime.app;
  const requestBodyLimits = bodyLimits(runtime.kestrel.limits);
  runningBuild = app.buildId;
  runningSiteUrl = runtime.public.siteUrl;
  setNuxtRenderer(rendererTarget(nitro, app, buildAssets, import.meta.dev));

  const handlers = kestrelHandlers(getKestrel(), {
    logger: consoleLogger,
    policy: () => accessLists().policy,
    inlineTypes: (kestrel) => inlineTypesFor(kestrel, modules),
    maxBodyBytes: (kestrel) => uploadLimits(kestrel, modules, config.modules).maxBodyBytes,
    bodyLimits: () => requestBodyLimits,
    onBootFailure: (err) => {
      if (getKestrelState().state !== "failed") recordBootFailure(err);
    },
    status: getKestrelState,
    details: probeDetailsSetting,
  });
  Object.assign(boundaryCast<KestrelHandlers>(nitro, "host"), handlers);

  nitro.hooks.hook("close", async () => {
    if (getKestrelState().state === "failed") return;
    try {
      await (await getKestrel()).stop(stopOptions());
    } catch (err) {
      consoleLogger.error("kestrel failed to stop", { reason: err instanceof Error ? err.message : String(err) });
    }
  });
});
