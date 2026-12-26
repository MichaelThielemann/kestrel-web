import type { BootCheck } from "@michaelthielemann/kestrel";
import type { HostProblem, LoadedProject, UpgradePlugin } from "@michaelthielemann/kestrel-upgrade/plugin";
import { layerHostProblems } from "../server/utils/host-checks";
import { projectBlobAreas } from "./blobAreas";
import { blockBodyFindings } from "./blockBodyData";
import { fieldBoundFindings } from "./fieldBoundData";
import { linkDataFindings } from "./linkData";
import { mediaTypeFindings } from "./mediaTypeData";
import { missingReferenceFindings } from "./missingReferenceData";
import { requiredGapFindings } from "./requiredData";
import { storedHtmlFindings } from "./storedHtmlData";
import { referenceSources } from "./storedReferences";
import { detectLayerProject, layerProjectData, loadDataModel, loadLayerProject, loadSharedCollectionsUi, loadSharedContentModel, prepareLayerProject } from "./load";
import { layerLocateModelFields, layerLocateSteps } from "./locators";
import { layerMediaWiring } from "./mediaWiring";
import { withLayerMigrationIds } from "./layerMigrationIds";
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
    blockLockProblems: data?.blockLockProblems ?? [],
    blockLockWarnings: data?.blockLockWarnings ?? [],
    ...(data?.contentTypes === undefined ? {} : { contentTypes: data.contentTypes }),
    ...(data?.fieldTypes === undefined ? {} : { fieldTypes: data.fieldTypes }),
    presetProblems: data?.presetProblems ?? [],
    presetWarnings: data?.presetWarnings ?? [],
    bootErrors: bootCheck.errors,
    complete: bootCheck.errors.length === 0 && bootCheck.notChecked.length === 0,
    ...(data?.siteModel === undefined ? {} : { siteModel: data.siteModel }),
    ...(data?.siteData === undefined ? {} : { siteData: data.siteData }),
    ...(bootCheck.manifest === undefined ? {} : { manifest: bootCheck.manifest }),
  });
}

/**
 * The layer's `UpgradePlugin`: detects a project built on this layer, loads its config, modules and
 * pipelines through jiti with the layer's own aliases and the schemas its build bundles, adds the layer's
 * rules to kestrel's own `DEFAULT_RULES`, and reports what the layer's server checks at boot beyond
 * `boot()` through `hostChecks`. `@michaelthielemann/kestrel-renderer-nuxt` is not in kestrel's sandbox
 * table, so it is declared known-safe here: its `setup()` only registers the `renderer@2` contract
 * kestrel-web itself provides at request time, nothing at boot. `dataModel` and `switchEdits` are hooks
 * the built-in `model/underscore-field` and `offer/event-queue` rules consult directly; this plugin does
 * not replace either rule. `dataFindings` adds the layer's own stored-value checks to `kestrel upgrade data`: link targets, page bodies against the block schema, collection fields above their bounds or with a value the field does not take, rich text with markup the next save removes, empty required fields of live content, files of a type their field does not accept and references to files or entries that do not exist.
 * `ops` (plugin API 6) answers {@link layerOpsFacts}: how a local copy starts, `instanceStateTables` (which the
 * automatic rollback of an update discards; it goes back only when the new release saved no stored content, and the
 * first update to a release that adds and fills a table at its first start is held when its verification fails), the
 * variables that hold secrets, those
 * the stored data depends on, the ids of the content migrations, the blob store and database file a deployed
 * environment's variables select, and the parts of the blob store the project's modules write to ({@link projectBlobAreas}).
 */
export function createLayerPlugin(): UpgradePlugin {
  return {
    kind: "kestrel-web",
    detect: detectLayerProject,
    async load(root, scratch, cache) {
      await prepareLayerProject(root, scratch, cache);
      return loadLayerProject(scratch);
    },
    sandbox: { "@michaelthielemann/kestrel-renderer-nuxt": (config) => config },
    rules: layerRules,
    locateSteps: layerLocateSteps,
    locateModelFields: layerLocateModelFields,
    dataModel: loadDataModel,
    async dataFindings(db, root) {
      const model = await loadSharedContentModel(root);
      const collectionsUi = await loadSharedCollectionsUi(root);
      const sources = await referenceSources(root);
      return [
        ...(await linkDataFindings(db, model)),
        ...(await blockBodyFindings(db, root, model, collectionsUi)),
        ...(await fieldBoundFindings(db, root, model, collectionsUi)),
        ...(await storedHtmlFindings(db, root, model, collectionsUi, sources)),
        ...(await mediaTypeFindings(db, root, model, collectionsUi)),
        ...(await missingReferenceFindings(db, root, model, collectionsUi)),
        ...(await requiredGapFindings(db, root, model, collectionsUi)),
      ];
    },
    switchEdits: layerSwitchEdits,
    idempotentPipelines: layerIdempotentPipelines,
    mediaWiring: layerMediaWiring,
    hostChecks: layerHostChecks,
    ops: async (root) => ({ ...(await withLayerMigrationIds(layerOpsFacts(root), root)), ...(await projectBlobAreas(root)) }),
  };
}
