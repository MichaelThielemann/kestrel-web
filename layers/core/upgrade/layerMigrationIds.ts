import { existsSync } from "node:fs";
import { join } from "node:path";
import type { OpsFacts } from "@michaelthielemann/kestrel-upgrade/plugin";
import { layerMigrationIds, layerMigrationPlan } from "../layer-migrations";
import { projectBlockSchema } from "./blockBodyData";
import { loadSharedContentModel } from "./load";

/**
 * The ids of the content migrations the layer itself brings to the project at `root`, which its block schema and
 * content model call for, with or without the `migrations` feature; none when either cannot be loaded, in which case
 * a production start that checks its migrations refuses and names them.
 */
export async function layerMigrationIdsOf(root: string): Promise<string[]> {
  try {
    const model = await loadSharedContentModel(root);
    const plan = layerMigrationPlan(model, await projectBlockSchema(root), (collection) => collection !== "pages" && existsSync(join(root, "schemas", `${collection}.body.json`)));
    return layerMigrationIds(plan);
  } catch {
    return [];
  }
}

/** `facts` with the ids of the layer's own migrations after those of the project's migration files. */
export async function withLayerMigrationIds(facts: OpsFacts, root: string): Promise<OpsFacts> {
  const own = await layerMigrationIdsOf(root);
  if (own.length === 0) return facts;
  return { ...facts, contentMigrations: [...(facts.contentMigrations ?? []), ...own] };
}
