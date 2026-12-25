import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import type { PresetStep } from "../../module-registry";
import type { PresetContext } from "../base";
import { BULK_ADVANCE_PIPELINE, BULK_MODULE, BULK_REMOVE_USER_PIPELINE, bulkActions, configuredBulkRoutes } from "../bulk";
import type { FeatureModule } from "../index";

export default function bulk(context: PresetContext): FeatureModule {
  const own: PresetStep[] = ["authn.requireUser"];
  const modules = context.modules ?? [];
  const routes = new Set(configuredBulkRoutes(modules).map((route) => route.pipeline));
  const actions = bulkActions({
    features: context.workflowEnabled === true ? ["workflow"] : [],
    modules,
    ...(context.collections === undefined ? {} : { collections: context.collections }),
    ...(context.collectionsUi === undefined ? {} : { collectionsUi: context.collectionsUi }),
  }).filter(({ route }) => routes.has(route.pipeline));
  return {
    modules: [BULK_MODULE],
    pipelines: {
      listBulkJobs: [...own, "bulk.list"],
      readBulkJob: [...own, "bulk.job"],
      cancelBulkJob: [...own, "bulk.cancel"],
      retryBulkJob: [...own, "bulk.retry"],
      removeBulkJob: [...own, "bulk.remove"],
      [BULK_ADVANCE_PIPELINE]: ["bulk.advance"],
      [BULK_REMOVE_USER_PIPELINE]: ["bulk.removeUser"],
      ...Object.fromEntries(actions.map(({ start, permission, route, action }): [string, PresetStep[]] => [start, [...own, `authz.require:${permission}`, `bulk.start:${route.pipeline}?action=${action}`]])),
    },
    patches: [],
    triggers: actions.map(({ collection, action, start }): TriggerConfig => ({ http: `POST /admin/${collection}/bulk/${action}`, pipeline: start })),
  };
}
