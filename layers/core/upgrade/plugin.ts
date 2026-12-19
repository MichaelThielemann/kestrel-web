import type { BootCheck } from "@michaelthielemann/kestrel";
import type { HostProblem, LoadedProject, UpgradePlugin } from "@michaelthielemann/kestrel-upgrade/plugin";
import { layerHostProblems } from "../server/utils/host-checks";
import { blockBodyFindings } from "./blockBodyData";
import { linkDataFindings } from "./linkData";
import { detectLayerProject, layerProjectData, loadDataModel, loadLayerProject, loadSharedContentModel, prepareLayerProject } from "./load";
import { layerLocateModelFields, layerLocateSteps } from "./locators";
import { layerMediaWiring } from "./mediaWiring";
import { layerOpsFacts } from "./ops";
import { layerRules } from "./rules";
import { layerIdempotentPipelines, layerSwitchEdits } from "./switchEdits";

/** The checks the layer's server runs at boot beyond `boot()`, for a project loaded by `loadLayerProject()` and its boot check. */
export function layerHostChecks(project: LoadedProject, bootCheck: BootCheck): HostProblem[] {
  const data = layerProjectData(project);
  return layerHostProblems({
    configModules: project.input.config.modules,
    modules: project.input.modules,
    pipelines: project.input.pipelines,
    collectionsUi: data?.collectionsUi ?? {},
    layoutProblems: data?.layoutProblems ?? [],
    blockLayoutProblems: data?.blockLayoutProblems ?? [],
    presetProblems: data?.presetProblems ?? [],
    presetWarnings: data?.presetWarnings ?? [],
    bootErrors: bootCheck.errors,
    complete: bootCheck.errors.length === 0 && bootCheck.notChecked.length === 0,
    ...(data?.siteModel === undefined ? {} : { siteModel: data.siteModel }),
    ...(bootCheck.manifest === undefined ? {} : { manifest: bootCheck.manifest }),
  });
}

/**
 * The layer's `UpgradePlugin`: detects a project built on this layer, loads its config, modules and
 * pipelines through jiti with the layer's own aliases and the schemas its build bundles, adds the layer's
 * rules to kestrel's own `DEFAULT_RULES`, and reports what the layer's server checks at boot beyond
 * `boot()` through `hostChecks`. `@michaelthielemann/kestrel-renderer-nuxt` is not in kestrel's sandbox
 * table, so it is declared known-safe here: its `setup()` only registers the `renderer@1` contract
 * kestrel-web itself provides at request time, nothing at boot. `dataModel` and `switchEdits` are hooks
 * the built-in `model/underscore-field` and `offer/event-queue` rules consult directly; this plugin does
 * not replace either rule. A failing `nuxt prepare` becomes a load issue rather than an exception, so the source-tier
 * rules, `blocks/condition` among them, still report what made it fail. `dataFindings` adds the layer's own stored-value checks to `kestrel upgrade data`: link targets and page bodies against the block schema.
 * `ops` (plugin API 6) answers {@link layerOpsFacts}: how a local copy starts, the variables that hold secrets and the
 * ids of the content migrations, which `kestrel update` reads, the blob store and database file a deployed
 * environment's variables select, and a readiness route, an export check and the migration switches, which it does not read.
 */
export function createLayerPlugin(): UpgradePlugin {
  return {
    kind: "kestrel-web",
    detect: detectLayerProject,
    async load(root, scratch, cache) {
      try {
        await prepareLayerProject(root, scratch, cache);
      } catch (error) {
        return { issues: [{ message: `nuxt prepare failed, so the load and boot checks did not run: ${error instanceof Error ? error.message : String(error)}` }] };
      }
      return loadLayerProject(scratch);
    },
    sandbox: { "@michaelthielemann/kestrel-renderer-nuxt": (config) => config },
    rules: layerRules,
    locateSteps: layerLocateSteps,
    locateModelFields: layerLocateModelFields,
    dataModel: loadDataModel,
    async dataFindings(db, root) {
      const model = await loadSharedContentModel(root);
      return [...(await linkDataFindings(db, model)), ...(await blockBodyFindings(db, root, model))];
    },
    switchEdits: layerSwitchEdits,
    idempotentPipelines: layerIdempotentPipelines,
    mediaWiring: layerMediaWiring,
    hostChecks: layerHostChecks,
    ops: layerOpsFacts,
  };
}
